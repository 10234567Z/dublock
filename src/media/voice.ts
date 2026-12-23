import type { InputAudioTrack } from 'mediabunny'
import type { PcmTake } from '../domain/model.ts'
import { audioPresentation } from './presentation.ts'

export function audible(pcm: PcmTake) {
  return pcm.samples.some(v => Math.abs(v) > 0.0005)
}

export async function readVoice(file: Blob, track: InputAudioTrack, start: number, duration: number, signal: AbortSignal) {
  const edit = await audioPresentation(file, track, signal)
  const from = Math.max(start, edit?.start ?? start)
  const to = Math.min(start + duration, edit?.end ?? Infinity)
  const silent = 'This take has no audible voice. Check the recording or choose another take.'
  if (!(from < to)) throw new Error(silent)
  const { AudioBufferSink } = await import('mediabunny')
  if (!await track.canDecode()) throw new Error('The audio codec is unsupported. Try an MP4 with AAC sound.')
  let pcm: PcmTake | undefined
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, to)) {
    signal.throwIfAborted()
    const rate = buffer.sampleRate
    pcm ??= { sampleRate: rate, samples: new Float32Array(Math.round(duration * rate)) }
    if (pcm.sampleRate !== rate) throw new Error('The audio sample rate changed. Export a constant-rate take.')
    const offset = Math.round((timestamp - start) * rate)
    // The sink returns whole buffers across both boundaries. Copy only
    // presented samples; keep the rest of the video timeline silent.
    let first = Math.max(0, -offset)
    let count = Math.min(buffer.length, pcm.samples.length - offset)
    if (edit) {
      // Round up to the first sample at or after each boundary, allowing
      // for floating-point noise when the boundary is exactly on a sample.
      first = Math.max(first, Math.ceil((edit.start - timestamp) * rate - 1e-7))
      count = Math.min(count, Math.ceil((edit.end - timestamp) * rate - 1e-7))
    }
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c)
      for (let i = first; i < count; i++) pcm.samples[offset + i] += data[i] / buffer.numberOfChannels
    }
  }
  if (!pcm || !audible(pcm)) throw new Error(silent)
  return pcm
}
