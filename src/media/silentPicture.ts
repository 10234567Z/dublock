// Chromium exposes this on Window; lib.dom only covers standard APIs.
declare const MediaStreamTrackProcessor: new (options: { track: MediaStreamTrack }) => {
  readable: ReadableStream<VideoFrame>
}

const limit = 15_000_000 // VideoFrame timestamps are microseconds.

/** Call at the end of the countdown. Await done for automatic completion or
 * errors; finish requests an early stop and returns the same promise. The
 * caller owns the camera throughout, including after abort. */
export async function recordSilentPicture(
  track: MediaStreamTrack, signal: AbortSignal, onTime: (ms: number) => void,
) {
  signal.throwIfAborted()
  if (track.kind !== 'video' || track.readyState !== 'live') throw new Error('Start a live camera to film a shot.')
  if (typeof MediaStreamTrackProcessor === 'undefined' || !globalThis.VideoEncoder) {
    throw new Error('Open DubLock in current Chrome or Edge to film a shot.')
  }

  const { BufferTarget, Output, Mp4OutputFormat, VideoSample, VideoSampleSource, canEncodeVideo } =
    await import('mediabunny')
  const { width, height, frameRate } = track.getSettings()
  const options = { bitrate: 5_000_000, latencyMode: 'realtime' } as const
  const settings = { ...options, width, height, frameRate }
  const codec = await canEncodeVideo('avc', settings) ? 'avc'
    : await canEncodeVideo('vp9', settings) ? 'vp9' : null
  signal.throwIfAborted()
  if (!codec) throw new Error('This browser cannot encode camera video. Choose a clip instead.')

  const target = new BufferTarget()
  const output = new Output({ target, format: new Mp4OutputFormat() })
  const source = new VideoSampleSource({ codec, ...options, keyFrameInterval: 1 })
  output.addVideoTrack(source)
  await output.start()
  let reader: ReadableStreamDefaultReader<VideoFrame>
  try {
    signal.throwIfAborted()
    if (track.readyState !== 'live') throw new Error('The camera disconnected.')
    reader = new MediaStreamTrackProcessor({ track }).readable.getReader()
  } catch (error) {
    await output.cancel()
    throw error
  }

  let stopping = false
  let failure: Error | undefined
  function stop() {
    if (stopping) return
    stopping = true
    void reader.cancel().catch(() => {})
  }
  function disconnected() {
    if (stopping) return
    failure = new Error('The camera stopped sending video. Try filming again.')
    stop()
  }

  async function capture() {
    let origin: number | undefined
    let pending: InstanceType<typeof VideoSample> | undefined
    let previous = 0
    let timer = window.setTimeout(disconnected, 3000)
    signal.addEventListener('abort', stop)
    track.addEventListener('ended', disconnected)
    try {
      while (!stopping) {
        const { value: frame } = await reader.read()
        if (!frame) {
          disconnected()
          break
        }
        try {
          if (stopping) break
          origin ??= frame.timestamp
          const time = Math.min(frame.timestamp - origin, limit)
          if (pending && time <= previous) continue
          window.clearTimeout(timer)
          timer = window.setTimeout(disconnected, 3000)
          // One frame of lookahead preserves variable cadence and gaps even
          // when the processor drops frames under encoder backpressure.
          if (pending) {
            pending.setDuration((time - previous) / 1e6)
            await source.add(pending)
            pending.close()
            pending = undefined
          }
          signal.throwIfAborted()
          if (time === limit) {
            stop()
            onTime(limit / 1000)
            break
          }
          pending = new VideoSample(frame.clone(), { timestamp: time / 1e6 })
          previous = time
          if (!stopping) onTime(time / 1000)
        } finally {
          frame.close()
        }
      }
      signal.throwIfAborted()
      if (failure) throw failure
      if (!pending && origin === undefined) throw new Error('No camera frames were recorded.')
      if (pending) {
        const duration = pending.duration || 1 / (frameRate || 30)
        pending.setDuration(Math.min(duration, (limit - previous) / 1e6))
        await source.add(pending)
      }
      signal.throwIfAborted()
      await output.finalize()
      signal.throwIfAborted()
      return new File([target.buffer!], 'Silent shot.mp4', { type: 'video/mp4' })
    } finally {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      track.removeEventListener('ended', disconnected)
      stop()
      reader.releaseLock()
      pending?.close()
      if (output.state === 'started') await output.cancel()
    }
  }
  const done = capture()
  // Also support callers that only await finish after a manual stop.
  void done.catch(() => {})
  return { done, finish: () => { stop(); return done } }
}
