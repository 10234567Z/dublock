import type { PcmTake } from '../domain/model.ts'

type Chunk = { frame: number; samples: Float32Array }

// Some browser operations can stay pending even after the tracks are stopped.
export async function waitForMedia<T>(pending: Promise<T>, signal: AbortSignal, message: string, ms = 10000) {
  const interrupted = Promise.withResolvers<never>()
  const cancel = () => interrupted.reject(signal.reason)
  const timer = setTimeout(() => interrupted.reject(new Error(message)), ms)
  signal.addEventListener('abort', cancel, { once: true })
  if (signal.aborted) cancel()
  try {
    return await Promise.race([interrupted.promise, pending])
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}

// Worklet messages arrive in order. Allow a little scheduling jitter at the
// edges, but never join two parts separated by missing microphone input.
export function checkRecording(chunks: Chunk[], rate: number, start: number, duration: number) {
  const end = start + Math.round(duration * rate / 1000)
  const tolerance = Math.round(rate * 0.04)
  const message = 'Microphone recording was interrupted. Retry the take.'
  let next = start
  for (const chunk of chunks) {
    if (chunk.frame >= end) break
    if (chunk.frame > next + (next === start ? tolerance : 0)) throw new Error(message)
    next = Math.max(next, chunk.frame + chunk.samples.length)
  }
  if (next < end - tolerance) throw new Error(message)
}

/** The play event can occur between audio blocks. Place each block exactly
 * once, and keep silence if an input block was lost. */
export function joinMic(chunks: Chunk[], rate: number, start: number, duration: number): PcmTake {
  const samples = new Float32Array(Math.round(duration * rate / 1000))
  for (const chunk of chunks) {
    const offset = chunk.frame - start
    const from = Math.max(0, -offset)
    const to = Math.min(chunk.samples.length, samples.length - offset)
    if (from < to) samples.set(chunk.samples.subarray(from, to), offset + from)
  }
  return { samples, sampleRate: rate }
}

export async function prepareMic(
  stream: MediaStream, ctx: AudioContext, setPeak: (peak: number) => void, signal: AbortSignal,
) {
  await waitForMedia(ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}mic.js`), signal,
    'The microphone took too long to start. Retry the take.')
  signal.throwIfAborted()
  const source = ctx.createMediaStreamSource(stream)
  const worklet = new AudioWorkletNode(ctx, 'dublock-mic', { channelCount: 1, channelCountMode: 'explicit' })
  const done = Promise.withResolvers<void>()
  const chunks: Chunk[] = []
  let start = 0
  worklet.port.onmessage = ({ data }) => {
    if (data.done) done.resolve()
    else if (data.samples) chunks.push(data)
    else setPeak(data.peak)
  }
  source.connect(worklet).connect(ctx.destination)
  return {
    arm: () => worklet.port.postMessage('start'),
    sync(playheadMs: number) {
      start = Math.round((ctx.currentTime - playheadMs / 1000) * ctx.sampleRate)
    },
    async stop(duration: number) {
      worklet.port.postMessage('stop')
      await waitForMedia(done.promise, signal, 'The microphone stopped responding. Retry the take.', 2000)
      signal.throwIfAborted()
      checkRecording(chunks, ctx.sampleRate, start, duration)
      return joinMic(chunks, ctx.sampleRate, start, duration)
    },
    dispose() {
      source.disconnect()
      worklet.disconnect()
      worklet.port.close()
      chunks.length = 0
    },
  }
}
