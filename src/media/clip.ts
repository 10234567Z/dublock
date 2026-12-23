import type { InputAudioTrack } from 'mediabunny'
import type { LipSample, PcmTake, Sensor, TrackingLog } from '../domain/model.ts'
import { LipSeries, sizeForTracking } from '../domain/geometry.ts'
import { openTracker, wait } from '../tracking/tracker.ts'
import { checkPresentation } from './presentation.ts'

export type Shot = {
  file: File
  width: number
  height: number
  start: number
  duration: number
  sensor: Sensor
  samples: LipSample[]
  log: TrackingLog
}

type Options = {
  sensor: Sensor
  voice: boolean
  job: AbortController
  progress: (value: number) => void
}

async function readVoice(track: InputAudioTrack, start: number, duration: number, signal: AbortSignal) {
  const { AudioBufferSink } = await import('mediabunny')
  if (!await track.canDecode()) throw new Error('The audio codec is unsupported. Try an MP4 with AAC sound.')
  let pcm: PcmTake | undefined
  // Preserve track offsets relative to the first visible frame, including codec pre-roll.
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, start + duration)) {
    signal.throwIfAborted()
    const rate = buffer.sampleRate
    pcm ??= { sampleRate: rate, samples: new Float32Array(Math.round(duration * rate)) }
    if (pcm.sampleRate !== rate) throw new Error('The audio sample rate changed. Export a constant-rate take.')
    const offset = Math.round((timestamp - start) * rate)
    const count = Math.min(buffer.length, pcm.samples.length - offset)
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c)
      for (let i = Math.max(0, -offset); i < count; i++) pcm.samples[offset + i] += data[i] / buffer.numberOfChannels
    }
  }
  if (!pcm || !audible(pcm)) throw new Error('This take has no audible voice. Check the recording or choose another take.')
  return pcm
}

export function audible(pcm: PcmTake) {
  return pcm.samples.some(v => Math.abs(v) > 0.0005)
}

/** Decode a reference without ever opening its audio track. The same pipeline
 * accepts a separate filmed performance when a microphone is unavailable. */
export async function readClip(file: File, { sensor, voice, job, progress }: Options) {
  const { signal } = job
  signal.throwIfAborted()
  if (!file.size || file.size > 180 * 1024 * 1024) throw new Error('Choose a video under 180 MB.')
  if (!globalThis.VideoDecoder) throw new Error('Open DubLock in current Chrome or Edge to decode video locally.')
  const { Input, BlobSource, MP4, QTFF, WEBM, CanvasSink } = await import('mediabunny')
  const input = new Input({ formats: [MP4, QTFF, WEBM], source: new BlobSource(file) })
  try {
    const video = await input.getPrimaryVideoTrack().catch(() => null)
    if (!video) throw new Error('Choose a playable MP4, MOV or WebM with a video track.')
    await checkPresentation(file, video, signal)
    const [first, end, width, height] = await Promise.all([
      video.getFirstTimestamp(), video.computeDuration(), video.getDisplayWidth(), video.getDisplayHeight(),
    ])
    const start = Math.max(first, 0)
    const duration = Math.round((end - start) * 1000)
    if (!(duration >= 1200 && duration <= 15000)) throw new Error('Trim to one line between 1.2 and 15 seconds.')
    if (width * height > 4096 * 2304 || Math.min(width, height) < 96 || Math.max(width, height) / Math.min(width, height) > 5) {
      throw new Error('Choose a standard portrait or landscape video, up to 4K.')
    }
    if (!await video.canDecode()) throw new Error('This video codec is unsupported. Try an H.264 MP4.')
    let pcm: PcmTake | undefined
    if (voice) {
      const audio = await input.getPrimaryAudioTrack()
      if (!audio) throw new Error('This take has no audio track. Choose a video with the voice you want to keep.')
      pcm = await readVoice(audio, start, duration / 1000, signal)
    }
    const series = new LipSeries(!voice)
    const sink = new CanvasSink(video, { ...sizeForTracking(width, height), fit: 'contain', poolSize: 2 })
    const tracker = await openTracker(sensor, job, ({ t, sample }) => series.add(t, sample), ({ t, blocked }) => {
      if (blocked && t !== undefined) series.add(t, null)
    })
    let log: TrackingLog
    try {
      let origin = 0, next = 0
      for await (const { canvas, timestamp } of sink.canvases(start, end)) {
        signal.throwIfAborted()
        const t = (timestamp - start) * 1000
        if (t < next - 0.1) continue
        // Cap high-frame-rate footage while keeping native presentation times.
        next = Math.floor(t * 0.03 + 0.003 + 1) / 0.03
        origin ||= performance.now() - t
        const delay = origin + t - performance.now()
        if (sensor === 'presage') {
          if (delay > 1) await wait(delay, signal)
          else if (delay < -45) origin -= delay // avoid a burst of late submissions
        }
        await tracker.frame(canvas, Math.max(0, t))
        progress(Math.min(0.99, t / duration))
      }
      log = await tracker.finish()
    } finally {
      tracker.dispose()
    }
    signal.throwIfAborted()
    const { samples } = series
    if (samples.length < 5 && !voice) {
      throw new Error('No clear mouth found. Use one well-lit face looking toward the camera.')
    }
    progress(1)
    return { shot: { file, width, height, start, duration, sensor, samples, log } satisfies Shot, pcm }
  } finally {
    input.dispose()
  }
}
