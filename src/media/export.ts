import type { PcmTake } from '../domain/model'
import { checkPresentation, PresentationError } from './presentation.ts'

class ExportError extends Error {}

function checkRate(rate: number) {
  if (!Number.isSafeInteger(rate) || rate <= 0 || rate > 0x7fffffff) {
    throw new RangeError('Invalid recording sample rate.')
  }
}

/** Translate once on the sample grid. The source stays untouched for subsequent adjustments. */
export function shiftPcm(take: PcmTake, shiftMs: number, durationMs: number): PcmTake {
  const { sampleRate, samples: input } = take
  checkRate(sampleRate)
  if (!Number.isFinite(shiftMs) || !Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError('Invalid shift or clip duration.')
  }
  const samples = new Float32Array(Math.round(durationMs * sampleRate / 1000))
  const offset = Math.sign(shiftMs) * Math.round(Math.abs(shiftMs) * sampleRate / 1000)
  const from = Math.max(0, -offset)
  const to = Math.max(0, offset)
  const count = Math.min(input.length - from, samples.length - to)
  if (count > 0) {
    samples.set(input.subarray(from, from + count), to)
    // Ramp at the actual joins with silence, including cuts inside the clip.
    const fade = Math.min(Math.floor(count / 2), Math.round(sampleRate * 0.003))
    for (let i = 0; i < fade; i++) {
      const gain = (1 - Math.cos(Math.PI * i / fade)) / 2
      samples[to + i] *= gain
      samples[to + count - 1 - i] *= gain
    }
  }
  return { sampleRate, samples }
}

/** Mono signed 16-bit little-endian PCM. */
export function wavBlob({ sampleRate, samples }: PcmTake): Blob {
  checkRate(sampleRate)
  const size = samples.length * 2
  if (size + 36 > 0xffffffff) throw new RangeError('Recording exceeds the WAV size limit.')
  const bytes = new Uint8Array(44 + size)
  const view = new DataView(bytes.buffer)
  const text = new TextEncoder()
  bytes.set(text.encode('RIFF'))
  view.setUint32(4, size + 36, true)
  bytes.set(text.encode('WAVEfmt '), 8)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  bytes.set(text.encode('data'), 36)
  view.setUint32(40, size, true)
  for (let i = 0; i < samples.length; i++) {
    const value = Math.round(samples[i] * 32768)
    view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, value)), true)
  }
  return new Blob([bytes], { type: 'audio/wav' })
}

/** Copy compressed picture packets in decode order; only the new mono take is encoded. */
export async function muxTake(
  source: Blob,
  { sampleRate, samples }: PcmTake,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted()
  checkRate(sampleRate)
  if (!samples.length) throw new Error('Record a take before exporting.')
  onProgress?.(0)
  const {
    Input, BlobSource, MP4, QTFF, WEBM, EncodedPacketSink, EncodedVideoPacketSource,
    Output, BufferTarget, Mp4OutputFormat, AudioSampleSource, AudioSample, canEncodeAudio,
  } = await import('mediabunny')
  signal?.throwIfAborted()
  const input = new Input({ source: new BlobSource(source), formats: [MP4, QTFF, WEBM] })
  const format = new Mp4OutputFormat()
  const output = new Output({ format, target: new BufferTarget() })
  try {
    const track = await input.getPrimaryVideoTrack().catch(cause => {
      throw new ExportError('Cannot read this clip. Try an H.264 MP4 or VP9 WebM, or save the WAV.', { cause })
    })
    if (!track) throw new ExportError('This file has no video track. Choose a clip or save the WAV.')
    await checkPresentation(source, track, signal)
    const codec = await track.getCodec()
    if (!codec || !format.getSupportedVideoCodecs().includes(codec)) {
      throw new ExportError(`Cannot copy ${codec?.toUpperCase() ?? 'this video codec'} to MP4. Try an H.264 MP4 or save the WAV.`)
    }
    const decoderConfig = await track.getDecoderConfig()
    const first = await track.getFirstTimestampOrNull()
    if (!decoderConfig || first === null) throw new ExportError('Missing picture data. Try another clip or save the WAV.')
    const settings = { numberOfChannels: 1, sampleRate, bitrate: 128000 }
    if (!await canEncodeAudio('aac', settings)) {
      const { registerAacEncoder } = await import('@mediabunny/aac-encoder')
      registerAacEncoder()
    }
    signal?.throwIfAborted()
    const video = new EncodedVideoPacketSource(codec)
    const audio = new AudioSampleSource({ codec: 'aac', bitrate: settings.bitrate })
    output.addVideoTrack(video, { rotation: await track.getRotation(), flip: await track.getFlip() })
    output.addAudioTrack(audio)
    await output.start()
    let cursor = 0
    async function writeThrough(end: number) {
      while (cursor < end && cursor < samples.length) {
        signal?.throwIfAborted()
        const data = samples.subarray(cursor, cursor + 8192)
        const sample = new AudioSample({
          data, format: 'f32', numberOfChannels: 1, sampleRate, timestamp: cursor / sampleRate,
        })
        try {
          await audio.add(sample)
        } finally {
          sample.close()
        }
        cursor += data.length
        onProgress?.(0.95 * cursor / samples.length)
      }
    }
    // Retain negative pre-roll for edit lists. Align a delayed first frame with PCM zero.
    const start = Math.max(0, first)
    for await (const packet of new EncodedPacketSink(track).packets()) {
      signal?.throwIfAborted()
      const timestamp = packet.timestamp - start
      await video.add(start ? packet.clone({ timestamp }) : packet, { decoderConfig })
      await writeThrough((timestamp + packet.duration) * sampleRate)
    }
    video.close()
    await writeThrough(samples.length)
    audio.close()
    await output.finalize()
    signal?.throwIfAborted()
    if (!output.target.buffer) throw new ExportError('MP4 export failed. Save the WAV instead.')
    const result = new Blob([output.target.buffer], { type: 'video/mp4' })
    onProgress?.(1)
    return result
  } catch (cause) {
    if (output.state === 'started') await output.cancel().catch(() => {})
    signal?.throwIfAborted()
    if (cause instanceof ExportError || cause instanceof PresentationError) throw cause
    throw new Error('Could not finish this MP4. Try an H.264 clip or save the WAV.', { cause })
  } finally {
    input.dispose()
  }
}
