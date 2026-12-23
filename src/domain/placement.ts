import type { PcmTake } from './model.ts'

/** Round the timeline and the signed shift independently, exactly once.
 * The editor's trim notice, playback and both exports share this boundary. */
export function placement({ samples, sampleRate }: PcmTake, shiftMs: number, durationMs: number) {
  const offset = Math.sign(shiftMs) * Math.round(Math.abs(shiftMs) * sampleRate / 1000)
  const length = Math.round(durationMs * sampleRate / 1000)
  const head = Math.min(samples.length, Math.max(0, -offset))
  const to = Math.min(length, Math.max(0, offset))
  const count = Math.min(samples.length - head, length - to)
  return { head, tail: samples.length - head - count, length, to, count }
}
