import type { LipSample, Match } from './model.ts'

// The grid weights time equally even if one camera delivers bursts of frames.
const step = 20
const maxGap = 120
const channels = ['open', 'width'] as const
type Point = Pick<LipSample, 'open' | 'width'>
type Trace = (Point | undefined)[]

function resample(samples: readonly LipSample[], duration: number): Trace {
  const frames = samples.filter(s => Number.isFinite(s.t) && s.t >= 0 && s.t <= duration &&
    Number.isFinite(s.open) && Number.isFinite(s.width))
    .sort((a, b) => a.t - b.t)
  // Bound isolated landmark jumps before interpolation. Keep eye-distance units
  // for the noise floor; correlation handles different mouth sizes later.
  const bounds = channels.map(key => {
    const sorted = frames.map(s => s[key]).sort((a, b) => a - b)
    const trim = Math.floor(sorted.length * 0.05)
    return [sorted[trim], sorted[sorted.length - 1 - trim]]
  })
  let right = 0
  return Array.from({ length: Math.round(duration / step) }, (_, i) => {
    const t = (i + 0.5) * step
    while (right < frames.length && frames[right].t < t) right++
    const a = frames[right - 1]
    const b = frames[right]
    if (!a && !b) return
    // A failed observation or tracker reset is a hard boundary. Even a
    // one-frame loss must break motion comparisons across the two segments.
    if (a?.gapAfter || b?.gapBefore) return
    const interpolate = (key: keyof Point, [lo, hi]: number[]) => {
      const clamp = (v: number) => Math.min(hi, Math.max(lo, v))
      if (!a || !b || b.t - a.t > maxGap) {
        const nearest = !a || (b && b.t - t < t - a.t) ? b : a
        return Math.abs(nearest.t - t) <= 35 ? clamp(nearest[key]) : undefined
      }
      const f = (t - a.t) / (b.t - a.t)
      return clamp(a[key]) * (1 - f) + clamp(b[key]) * f
    }
    const open = interpolate('open', bounds[0])
    const width = interpolate('width', bounds[1])
    if (open !== undefined && width !== undefined) return { open, width }
  })
}

class Correlation {
  n = 0
  x = 0
  y = 0
  xx = 0
  yy = 0
  xy = 0

  add(x: number, y: number) {
    this.n++
    this.x += x
    this.y += y
    this.xx += x * x
    this.yy += y * y
    this.xy += x * y
  }

  measure() {
    const { n, x, y, xx, yy, xy } = this
    if (!n) return { weight: 0, value: 0 }
    const vx = xx - x * x / n
    const vy = yy - y * y / n
    // Ignore subpixel jitter, and gradually admit quieter channels.
    const rms = Math.sqrt(Math.max(0, Math.min(vx, vy) / n))
    const weight = Math.min(1, Math.max(0, (rms - 0.004) / 0.012))
    return { weight, value: weight ? (xy - x * y / n) / Math.sqrt(vx * vy) : 0 }
  }
}

function compare(ref: Trace, take: Trace, start: number, end: number, lag: number) {
  const shape = [new Correlation(), new Correlation()]
  const motion = [new Correlation(), new Correlation()]
  let consecutive = 0
  for (let i = start; i < end; i++) {
    const a = ref[i]
    const b = take[i - lag] // positive lag plays an earlier take sample now
    if (!a || !b) {
      consecutive = 0
      continue
    }
    consecutive++
    for (let c = 0; c < channels.length; c++) {
      const key = channels[c]
      shape[c].add(a[key], b[key])
      // 80 ms changes distinguish articulation from slow pose changes.
      if (consecutive > 4) {
        motion[c].add(a[key] - ref[i - 4]![key], b[key] - take[i - lag - 4]![key])
      }
    }
  }
  let sum = 0
  let weight = 0
  for (let c = 0; c < channels.length; c++) {
    const level = shape[c].measure()
    const change = motion[c].measure()
    const w = Math.min(level.weight, change.weight) * (c === 0 ? 1 : 0.65)
    sum += w * (0.7 * level.value + 0.3 * change.value)
    weight += w
  }
  const coverage = shape[0].n / (end - start)
  const informative = weight >= 0.14 && motion[0].n >= 14
  const score = informative ? Math.max(0, Math.min(1, sum / weight)) : 0
  return { lag, score, coverage, informative }
}

function search(ref: Trace, take: Trace, start: number, end: number, center: number, radius: number) {
  const candidates = []
  for (let lag = center - radius; lag <= center + radius; lag++) {
    const candidate = compare(ref, take, start, end, lag)
    if (candidate.coverage >= 0.55 && candidate.informative) candidates.push(candidate)
  }
  // A small overlap preference discourages discarding difficult stretches.
  const rank = (c: ReturnType<typeof compare>) => c.score + 0.12 * c.coverage
  candidates.sort((a, b) => rank(b) - rank(a) || Math.abs(a.lag - center) - Math.abs(b.lag - center))
  const best = candidates[0]
  if (!best) return
  const ambiguous = candidates.some(c =>
    Math.abs(c.lag - best.lag) >= 8 && c.score >= best.score - 0.065)
  return { ...best, ambiguous }
}

/** Estimate a single playback delay; local fits diagnose changes in pacing. */
export function align(reference: readonly LipSample[], take: readonly LipSample[], durationMs: number): Match {
  const empty: Match = {
    shiftMs: 0, coverage: 0, score: 0, verdict: 'unmeasured', windows: [],
    reason: 'Use a clip between 1.2 and 15 seconds.',
  }
  if (!Number.isFinite(durationMs) || durationMs < 1200 || durationMs > 15000) return empty
  const ref = resample(reference, durationMs)
  const radius = Math.min(40, Math.floor(ref.length / 3))
  // A later filmed take can extend past the picture. Its tail moves inside
  // the shot under a negative shift and must participate in that comparison.
  const extra = take.some(s => s.t > durationMs) ? Math.max(40, radius + 18) * step : 0
  const live = resample(take, durationMs + extra)
  const best = search(ref, live, 0, ref.length, 0, radius)
  if (!best) {
    const { coverage } = compare(ref, live, 0, ref.length, 0)
    return { ...empty, coverage, reason: coverage < 0.55
      ? 'Too little shared tracking. Keep your mouth in view.'
      : 'Too little lip movement to measure timing.' }
  }

  const windows: Match['windows'] = []
  const count = Math.round(durationMs / 1000)
  const usable = best.score >= 0.45 && !best.ambiguous
  const center = usable ? best.lag : 0
  let earliest = Infinity
  let latest = -Infinity
  let measured = 0
  for (let k = 0; k < count; k++) {
    const start = Math.round(k * ref.length / count)
    const end = Math.round((k + 1) * ref.length / count)
    const local = count === 1 ? best : search(ref, live, start, end, center, 18)
    const reliable = local && !local.ambiguous && local.score >= 0.58
    if (reliable) {
      measured++
      earliest = Math.min(earliest, local.lag)
      latest = Math.max(latest, local.lag)
    }
    windows.push({
      startMs: start * step, endMs: k === count - 1 ? durationMs : end * step,
      shiftMs: reliable ? local.lag * step : null, score: local?.score ?? 0,
    })
  }
  const result = { score: best.score, coverage: best.coverage, windows, shiftMs: center * step }
  const drift = latest - earliest >= 5 || (usable && (latest - center >= 5 || center - earliest >= 5))
  let reason = ''
  if (drift) reason = 'The pace changes. One shift won’t line up every phrase.'
  else if (best.score < 0.45) reason = 'Lip movements differ. Try matching the rhythm again.'
  else if (best.ambiguous) reason = 'Several offsets fit. Check the timing by ear.'
  else if (best.coverage < 0.72) reason = 'Tracking covers only part of the line. Check the gaps.'
  else if (best.score < 0.68 || measured < Math.ceil(count / 2))
    reason = 'Some lip movements differ. Listen through the line.'
  else if (Math.abs(best.lag) === radius)
    reason = 'The offset reached the search limit. Check the start.'
  if (reason) return { ...result, verdict: 'review', reason }
  return { ...result, verdict: 'match',
    reason: center ? 'One shift lines up the lip movements.' : 'Lip movements line up without a shift.' }
}
