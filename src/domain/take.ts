import { align } from './alignment.ts'
import { closureTime } from './closure.ts'
import { sampleAt } from './geometry.ts'
import { placement } from './placement.ts'
import type { LipSample, Match, PcmTake, TrackingLog } from './model.ts'

export interface Take {
  id: number
  samples: LipSample[]
  durationMs: number
  pcm?: PcmTake
  source: 'camera' | 'file' | 'rehearsal'
  match: Match
  edit: number
  adjusted: boolean
  closureMs?: number
  log?: TrackingLog
}

export function makeTake(
  reference: LipSample[], duration: number, id: number,
  source: Take['source'], samples: LipSample[], pcm?: PcmTake, log?: TrackingLog,
): Take {
  const match = align(reference, samples, duration)
  // Imported PCM spans its own video, which can be shorter or longer than the picture.
  const durationMs = pcm ? Math.round(pcm.samples.length * 1000 / pcm.sampleRate) : duration
  const closureMs = match.verdict === 'unmeasured' ? undefined : closureTime(reference, samples, durationMs)
  return { id, source, samples, durationMs, pcm, match, edit: match.shiftMs, adjusted: false, closureMs, log }
}

export const activeShift = (take?: Take) => take?.adjusted ? take.edit : 0

/** Never carry a nearby mouth shape into silence padded before or after a take. */
export function takeSample(take: Take, pictureTime: number) {
  const t = pictureTime - activeShift(take)
  return t < 0 || t >= take.durationMs ? null : sampleAt(take.samples, t)
}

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
  if (match.verdict === 'unmeasured') return match.reason
  if (match.verdict === 'review') {
    const candidate = match.shiftMs ? `Candidate: ${shiftLabel(match.shiftMs)}.` : 'No shift suggested.'
    return `${match.reason} ${candidate}`
  }
  if (!match.shiftMs) return 'Suggested: keep raw timing (0 ms).'
  return `Suggested: ${Math.abs(match.shiftMs)} ms ${match.shiftMs > 0 ? 'later' : 'earlier'}.`
}

/** Describe the next performance in the performer's direction of movement.
 * A positive edit delays an early performance. Avoid coaching a shift on a
 * weak match, even if the editor can audition a candidate. */
export function rehearsalHint(match: Match) {
  if (match.verdict === 'unmeasured') return match.reason
  if (match.verdict === 'review') return `${match.reason} Compare the outlines frame by frame.`
  const gap = Math.abs(match.shiftMs)
  if (!gap) return 'Your lip movements line up with the picture. Try the same rhythm with the mic on.'
  const early = match.shiftMs > 0
  const advice = gap <= 60 ? 'Keep this rhythm.' : early ? 'Try coming in a little later.' : 'Try coming in a little earlier.'
  return `Your lips moved about ${gap} ms ${early ? 'early' : 'late'}. ${advice}`
}

export function timingChoice(take: Take) {
  if (!take.adjusted) return 'Raw · 0 ms'
  const suggested = take.edit === take.match.shiftMs
  const label = suggested && take.match.verdict === 'match' ? 'Suggested'
    : suggested && take.edit ? 'Candidate' : 'Manual'
  return `${label} · ${shiftLabel(take.edit)}`
}

export function trimNotice(pcm: PcmTake | undefined, ms: number, duration: number) {
  if (!pcm) return null
  const { head, tail } = placement(pcm, ms, duration)
  if (!head && !tail) return null
  const time = (count: number) => {
    const value = count * 1000 / pcm.sampleRate
    return value < 1 ? '<1 ms' : `${Number(value.toFixed(2))} ms`
  }
  const ends = [head && `${time(head)} from the start`, tail && `${time(tail)} from the end`]
  return `Export trims ${ends.filter(Boolean).join(' and ')} of the take.`
}
