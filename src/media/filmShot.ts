import { wait } from '../tracking/tracker.ts'
import { getDevices, safeMediaError, waitForMedia } from './devices.ts'
import { recordSilentPicture } from './silentPicture.ts'

export type Filming =
  | { step: 'permission' | 'starting' | 'finishing' }
  | { step: 'preview'; start: () => void; fps?: number }
  | { step: 'count'; count: number }
  | { step: 'record'; elapsed: number; finish: () => void }

/** Count displayed preview frames, independent of the camera's advertised
 * settings. This pass never reads pixels or opens a tracker. */
async function preview(video: HTMLVideoElement, signal: AbortSignal, show: (state: Filming) => void) {
  const begin = Promise.withResolvers<void>()
  const update = (fps?: number) => show({ step: 'preview', start: begin.resolve, fps })
  update()
  let frames = 0, since = performance.now()
  function count() {
    frames++
    handle = video.requestVideoFrameCallback(count)
  }
  let handle = video.requestVideoFrameCallback(count)
  const timer = window.setInterval(() => {
    const now = performance.now()
    if (!signal.aborted) update(Math.round(frames * 1000 / (now - since)))
    since = now
    frames = 0
  }, 1000)
  try {
    await waitForMedia(begin.promise, signal, 'Preview ended after a minute. Enable the camera to try again.', 60000)
  } finally {
    window.clearInterval(timer)
    video.cancelVideoFrameCallback(handle)
  }
}

/** The optional original picture is the only camera movie the studio keeps.
 * Recording does not grant permission to track a face. No tracker opens here. */
export async function filmShot(video: HTMLVideoElement, job: AbortController, show: (state: Filming) => void) {
  const { signal } = job
  let stream: MediaStream | undefined
  const interrupted = () => job.abort(new Error('The camera was interrupted. Please film the shot again.'))
  const hidden = () => {
    if (document.hidden) job.abort(new Error('Camera stopped because you left the tab.'))
  }
  function release() {
    stream?.getTracks().forEach(track => {
      track.removeEventListener('ended', interrupted)
      track.removeEventListener('mute', interrupted)
      track.stop()
    })
    video.srcObject = null
  }
  signal.addEventListener('abort', release, { once: true })
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('pagehide', interrupted)
  try {
    hidden()
    signal.throwIfAborted()
    if (!('MediaStreamTrackProcessor' in window) || !globalThis.VideoEncoder || !globalThis.VideoDecoder ||
        !video.requestVideoFrameCallback) {
      throw new Error('Use current desktop Chrome or Edge to film a shot, or choose an existing clip.')
    }
    stream = await getDevices('picture', signal)
    signal.throwIfAborted()
    const track = stream.getVideoTracks()[0]
    if (!track || track.readyState !== 'live') throw new Error('No camera video. Check the device and retry.')
    track.addEventListener('ended', interrupted, { once: true })
    video.muted = true
    video.srcObject = stream
    // Preload the muxer before the performer starts the count-in.
    await waitForMedia(Promise.all([video.play(), import('mediabunny')]), signal,
      'The camera preview took too long to start. Retry or choose a file.')
    signal.throwIfAborted()
    track.addEventListener('mute', interrupted, { once: true })
    await preview(video, signal, show)
    signal.throwIfAborted()
    for (let count = 3; count > 0; count--) {
      show({ step: 'count', count })
      await wait(1000, signal)
    }
    signal.throwIfAborted()
    show({ step: 'starting' })
    let finishing = false
    const finish = () => {
      if (finishing || signal.aborted) return
      finishing = true
      show({ step: 'finishing' })
      void recording.finish()
    }
    const recording = await waitForMedia(recordSilentPicture(track, signal, elapsed => {
      if (!finishing && !signal.aborted) show({ step: 'record', elapsed, finish })
    }), signal, 'Couldn’t start video recording. Choose a file instead.')
    const file = await waitForMedia(recording.done, signal, 'The camera stopped responding. Retry the shot.', 21000)
    signal.throwIfAborted()
    return file
  } catch (cause) {
    const error = signal.aborted ? signal.reason : safeMediaError(cause, 'picture')
    job.abort(error)
    throw error
  } finally {
    document.removeEventListener('visibilitychange', hidden)
    window.removeEventListener('pagehide', interrupted)
    signal.removeEventListener('abort', release)
    release()
  }
}
