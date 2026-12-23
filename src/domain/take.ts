import { align } from './alignment.ts'
import type { LipSample, Match, PcmTake, TrackingLog } from './model.ts'

export interface Take {
  id: number
  samples: LipSample[]
  pcm?: PcmTake
  source: 'camera' | 'file' | 'rehearsal'
  match: Match
  edit: number
  adjusted: boolean
  log?: TrackingLog
}

export function makeTake(
  reference: LipSample[], duration: number, id: number,
  source: Take['source'], samples: LipSample[], pcm?: PcmTake, log?: TrackingLog,
): Take {
  const match = align(reference, samples, duration)
  return { id, source, samples, pcm, match, edit: match.shiftMs, adjusted: false, log }
}

export const activeShift = (take?: Take) => take?.adjusted ? take.edit : 0

/** A short moving comparison during rehearsal. Avoid reporting a lag from
 * static poses, sparse input or an ambiguous interval. */
export function cue(ref: LipSample[], live: LipSample[], at: number): number | null {
  if (at < 1200) return null
  const start = Math.max(0, at - 1800)
  const section = (trace: LipSample[]) =>
    trace.filter(p => p.t >= start && p.t <= at).map(p => ({ ...p, t: p.t - start }))
  const match = align(section(ref), section(live), at - start)
  return match.verdict === 'match' ? match.shiftMs : null
}

export function shiftLabel(ms: number) {
  return `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms)} ms`
}

export function clock(ms: number) {
  const cs = Math.max(0, Math.round(ms / 10))
  return `${String(Math.floor(cs / 100)).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

export function timingHint(match: Match) {
  if (match.verdict !== 'match' || !match.shiftMs) return match.reason
  return match.shiftMs > 0
    ? `Your take starts ahead. Try delaying it by ${match.shiftMs} ms.`
    : `Your take falls behind. Try moving it ${-match.shiftMs} ms earlier.`
}

export function cutWarning(pcm: PcmTake | undefined, ms: number, duration: number) {
  if (!pcm) return false
  const first = Math.max(0, Math.round(-ms * pcm.sampleRate / 1000))
  const end = Math.max(0, Math.round((duration - ms) * pcm.sampleRate / 1000))
  const hasSound = (samples: Float32Array) => samples.some(v => Math.abs(v) > 0.015)
  return hasSound(pcm.samples.subarray(0, first)) || hasSound(pcm.samples.subarray(end))
}
