import type { PcmTake } from '../domain/model.ts'

type Chunk = { frame: number; samples: Float32Array }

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
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}mic.js`)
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
      const timeout = window.setTimeout(() => done.reject(new Error('The microphone stopped responding. Retry the take.')), 2000)
      try {
        await done.promise
        signal.throwIfAborted()
        return joinMic(chunks, ctx.sampleRate, start, duration)
      } finally {
        clearTimeout(timeout)
        source.disconnect()
        worklet.disconnect()
        worklet.port.close()
        chunks.length = 0
      }
    },
  }
}
