import type { LipSample } from '../domain/model.ts'
import { sizeForTracking } from '../domain/geometry.ts'
import { openTracker, wait, type Tracker } from '../tracking/tracker.ts'
import type { Shot } from './clip.ts'
import { audible } from './voice.ts'
import { prepareMic, waitForMedia } from './mic.ts'
import { CameraReadings } from './camera.ts'

export type Live = {
  phase: 'permission' | 'setup' | 'frame' | 'count' | 'perform' | 'finish'
  count: number
  current: LipSample | null
  samples: LipSample[]
  time: number
  at: number
  delayed: boolean
  hint: string
  hz: number
  peak: number
}

export const initialLive: Live = {
  phase: 'permission', count: 0, current: null, samples: [], time: 0, at: 0,
  delayed: false, hint: '', hz: 0, peak: 0,
}

function safeMediaError(error: unknown, voice: boolean) {
  const devices = voice ? 'camera and microphone' : 'camera'
  if (error instanceof DOMException) {
    if (error.name === 'AbortError') return new Error('Capture was interrupted. Check your devices and retry.')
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
  let mic: Awaited<ReturnType<typeof prepareMic>> | undefined
  let frameId = 0
  const endDevices = () => {
    audio?.removeEventListener('statechange', checkAudio)
    if (frameId) camera.cancelVideoFrameCallback(frameId)
    stream?.getTracks().forEach(track => {
      track.removeEventListener('ended', ended)
      track.removeEventListener('mute', interrupted)
      track.stop()
    })
    camera.srcObject = null
    picture.pause()
  }
  const left = () => {
    if (document.hidden) job.abort(new Error('Capture stopped because the studio was hidden.'))
  }
  const ended = () => job.abort(new Error('A device disconnected. Check your camera and retry.'))
  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.isComposing) job.abort()
  }
  const interrupted = () => job.abort(new Error('Microphone recording was interrupted. Retry the take.'))
  const checkAudio = () => {
    if (audio && audio.state !== 'running') interrupted()
  }
  signal.addEventListener('abort', endDevices, { once: true })
  document.addEventListener('visibilitychange', left)
  window.addEventListener('pagehide', ended)
  window.addEventListener('keydown', escape)
  const readings = new CameraReadings()
  const state: Live = { ...initialLive, samples: readings.samples }
  const render = (values: Partial<Live>) => {
    Object.assign(state, values)
    if (!signal.aborted) update({ ...state })
  }
  try {
    signal.throwIfAborted()
    if (document.hidden) throw new Error('Keep this tab visible to start capture.')
    if (!camera.requestVideoFrameCallback) throw new Error('Use current Chrome or Edge to time a camera take.')
    picture.muted = true
    picture.currentTime = shot.start
    // Start on the user gesture and handle failure even while permission is pending.
    const resume = audio?.resume().catch(interrupted)
    stream = await getDevices(voice, signal)
    signal.throwIfAborted()
    stream.getTracks().forEach(track => track.addEventListener('ended', ended, { once: true }))
    render({ phase: 'setup' })
    camera.srcObject = stream
    camera.muted = true
    await waitForMedia(Promise.all([camera.play(), resume]), signal, 'The camera took too long to start. Retry the take.')
    signal.throwIfAborted()
    if (audio) mic = await prepareMic(stream, audio, peak => { state.peak = peak }, signal)
    const canvas = document.createElement('canvas')
    Object.assign(canvas, sizeForTracking(camera.videoWidth, camera.videoHeight))
    const ctx = canvas.getContext('2d', { willReadFrequently: shot.sensor === 'presage' })!
    tracker = await openTracker(shot.sensor, job,
      ({ t, sample }) => readings.observe(t, sample, performance.now() - start),
      guidance => readings.guide(guidance))
    const start = performance.now()
    let previous = -Infinity
    const frame: VideoFrameRequestCallback = (now, meta) => {
      if (signal.aborted) return
      frameId = camera.requestVideoFrameCallback(frame)
      const stamp = meta.captureTime
      const t = (stamp !== undefined && stamp <= now + 25 && stamp > now - 500 ? stamp : meta.presentationTime) - start
      if (t - previous < 22) return
      previous = t
      try {
        ctx.drawImage(camera, 0, 0, canvas.width, canvas.height)
      } catch {
        return ended()
      }
      void tracker!.frame(canvas, t).catch(error => job.abort(error))
    }
    frameId = camera.requestVideoFrameCallback(frame)
    // The count-in waits for a face. Signal loss during performance is kept as a gap.
    for (;;) {
      const elapsed = performance.now() - start
      const { ready, ...view } = readings.view(elapsed)
      if (ready) break
      render({ ...view, phase: view.count ? 'count' : 'frame' })
      if (elapsed > 18000) throw new Error(`Couldn’t keep a clear view. ${view.hint || 'Move closer, face the light and try again.'}`)
      await wait(40, signal)
    }
    const input = stream.getAudioTracks()[0]
    audio?.addEventListener('statechange', checkAudio)
    input?.addEventListener('mute', interrupted, { once: true })
    checkAudio()
    if (audio && (!input || input.muted || input.readyState !== 'live')) interrupted()
    signal.throwIfAborted()
    readings.arm()
    mic?.arm()
    await waitForMedia(picture.play(), signal, 'Picture playback took too long to start. Retry the take.')
    signal.throwIfAborted()
    const head = (picture.currentTime - shot.start) * 1000
    readings.sync(performance.now() - start - head, shot.duration)
    mic?.sync(head)
    for (;;) {
      render({ ...readings.view(performance.now() - start), phase: 'perform', count: 0 })
      const position = (picture.currentTime - shot.start) * 1000
      const done = state.time >= shot.duration
      // A normal end also pauses the video. Allow for rounding and a late
      // final timer tick, but check both clocks even on that last tick.
      const early = Math.min(state.time, position) < shot.duration - 50
      if (picture.error || picture.seeking || (picture.paused && !picture.ended) ||
          ((picture.ended || done) && early) || Math.abs(state.time - position) > 180) {
        throw new Error('Picture playback stalled. Close other tabs and retry this take.')
      }
      if (done) break
      await wait(28, signal)
    }
    render({ phase: 'finish', time: shot.duration, current: null, hint: '' })
    const pcm = await mic?.stop(shot.duration)
    endDevices()
    const log = await tracker.finish()
    if (pcm && !audible(pcm)) throw new Error('No audio detected. Check the microphone and record again.')
    if (!voice && readings.samples.length < 5) {
      throw new Error('Too few lip readings during the shot. Keep your face in view and try rehearsing again.')
    }
    // A performer can still use their recorded voice manually after losing
    // tracking. The count-in must never turn it into a measured performance.
    log.camera = readings.summary()
    return { pcm, samples: readings.samples, log }
  } catch (error) {
    throw signal.aborted ? signal.reason : safeMediaError(error, voice)
  } finally {
    document.removeEventListener('visibilitychange', left)
    window.removeEventListener('pagehide', ended)
    window.removeEventListener('keydown', escape)
    signal.removeEventListener('abort', endDevices)
    endDevices()
    tracker?.dispose()
    mic?.dispose()
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
  }
}
