import type { LipSample } from '../domain/model.ts'
import { sizeForTracking } from '../domain/geometry.ts'
import { openTracker, wait, type Tracker } from '../tracking/tracker.ts'
import { audible, type Shot } from './clip.ts'
import { prepareMic } from './mic.ts'

export type Live = {
  phase: 'permission' | 'setup' | 'frame' | 'count' | 'perform' | 'finish'
  count: number
  current: LipSample | null
  samples: LipSample[]
  time: number
  hz: number
  peak: number
}

export const initialLive: Live = {
  phase: 'permission', count: 0, current: null, samples: [], time: 0, hz: 0, peak: 0,
}

function safeMediaError(error: unknown, voice: boolean) {
  const devices = voice ? 'camera and microphone' : 'camera'
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return new Error(`Allow ${devices} access in your browser to start.`)
    if (error.name === 'NotFoundError') return new Error(`Connect your ${devices}, or import a filmed take.`)
    if (error.name === 'NotReadableError') return new Error(`Close other apps using your ${devices} and retry.`)
  }
  return error
}

function getDevices(voice: boolean, signal: AbortSignal) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Open DubLock over HTTPS or localhost to use your camera.')
  return new Promise<MediaStream>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
      audio: voice && { echoCancellation: false, autoGainControl: false, noiseSuppression: false, channelCount: 1 },
    }).then(stream => {
      if (signal.aborted) stream.getTracks().forEach(track => track.stop())
      else resolve(stream)
    }, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

type Capture = {
  shot: Shot
  picture: HTMLVideoElement
  camera: HTMLVideoElement
  voice: boolean
  job: AbortController
  update: (state: Live) => void
}

export async function capture({ shot, picture, camera, voice, job, update }: Capture) {
  const { signal } = job
  const audio = voice ? new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 }) : null
  let stream: MediaStream | undefined
  let tracker: Tracker | undefined
  let frameId = 0
  const endDevices = () => {
    camera.cancelVideoFrameCallback(frameId)
    stream?.getTracks().forEach(track => track.stop())
    camera.srcObject = null
    picture.pause()
  }
  const left = () => {
    if (document.hidden) job.abort(new Error('Capture stopped because the studio was hidden.'))
  }
  const ended = () => job.abort(new Error('A device disconnected. Check your camera and retry.'))
  signal.addEventListener('abort', endDevices, { once: true })
  document.addEventListener('visibilitychange', left)
  window.addEventListener('pagehide', ended)
  const state: Live = { ...initialLive, samples: [] }
  const render = (values: Partial<Live>) => {
    Object.assign(state, values)
    if (!signal.aborted) update({ ...state })
  }
  try {
    signal.throwIfAborted()
    if (!camera.requestVideoFrameCallback) throw new Error('Use current Chrome or Edge to time a camera take.')
    picture.muted = true
    picture.currentTime = shot.start
    const resume = audio?.resume()
    stream = await getDevices(voice, signal)
    signal.throwIfAborted()
    stream.getTracks().forEach(track => track.addEventListener('ended', ended, { once: true }))
    render({ phase: 'setup' })
    camera.srcObject = stream
    camera.muted = true
    await camera.play()
    await resume
    signal.throwIfAborted()
    const mic = audio ? await prepareMic(stream, audio, peak => { state.peak = peak }, signal) : null
    const canvas = document.createElement('canvas')
    Object.assign(canvas, sizeForTracking(camera.videoWidth, camera.videoHeight))
    const ctx = canvas.getContext('2d', { willReadFrequently: shot.sensor === 'presage' })!
    let zero = Infinity, last = -Infinity, newest = -Infinity
    const recent: number[] = []
    tracker = await openTracker(shot.sensor, job, ({ t, sample }) => {
      if (sample) {
        const time = t - zero
        if (time >= 0 && time <= shot.duration) state.samples.push({ ...sample, t: time, anchor: undefined })
        if (t > newest) {
          last = t
          recent.push(t)
        }
      }
      if (t > newest) {
        newest = t
        state.current = sample
      }
    })
    const start = performance.now()
    let previous = -Infinity
    const frame: VideoFrameRequestCallback = (now, meta) => {
      if (signal.aborted) return
      frameId = camera.requestVideoFrameCallback(frame)
      const stamp = meta.captureTime ?? meta.presentationTime
      const t = (stamp <= now + 25 && stamp > now - 500 ? stamp : now) - start
      if (t - previous < 22) return
      previous = t
      ctx.drawImage(camera, 0, 0, canvas.width, canvas.height)
      void tracker!.frame(canvas, t).catch(error => job.abort(error))
    }
    frameId = camera.requestVideoFrameCallback(frame)
    const refresh = (phase: Live['phase'], count = 0) => {
      const elapsed = performance.now() - start
      while (recent[0] < elapsed - 1000) recent.shift()
      if (elapsed - last > 220) state.current = null
      render({ phase, count, hz: recent.length, time: Math.max(0, Math.min(shot.duration, elapsed - zero)) })
      return elapsed
    }
    // The count-in waits for a face. Signal loss during performance is kept as a gap.
    let locked = 0
    for (;;) {
      const elapsed = refresh(locked ? 'count' : 'frame', locked ? Math.ceil((locked + 3000 - performance.now()) / 1000) : 0)
      if (!state.current || recent.length < 3) locked = 0
      else if (!locked) locked = performance.now()
      if (locked && performance.now() - locked >= 3000) break
      if (elapsed > 18000) throw new Error('Couldn’t keep a clear view. Move closer, face the light and try again.')
      await wait(40, signal)
    }
    mic?.arm()
    await picture.play()
    signal.throwIfAborted()
    const head = (picture.currentTime - shot.start) * 1000
    zero = performance.now() - start - head
    mic?.sync(head)
    while (refresh('perform') - zero < shot.duration) {
      const drift = state.time - (picture.currentTime - shot.start) * 1000
      if (!picture.ended && (picture.paused || Math.abs(drift) > 180)) {
        throw new Error('Picture playback stalled. Close other tabs and retry this take.')
      }
      await wait(28, signal)
    }
    render({ phase: 'finish', time: shot.duration })
    const pcm = await mic?.stop(shot.duration)
    endDevices()
    const log = await tracker.finish()
    if (pcm && !audible(pcm)) throw new Error('No audio detected. Check the microphone and record again.')
    return { pcm, samples: state.samples.sort((a, b) => a.t - b.t), log }
  } catch (error) {
    throw signal.aborted ? signal.reason : safeMediaError(error, voice)
  } finally {
    document.removeEventListener('visibilitychange', left)
    window.removeEventListener('pagehide', ended)
    signal.removeEventListener('abort', endDevices)
    endDevices()
    tracker?.dispose()
    if (audio && audio.state !== 'closed') await audio.close()
  }
}
