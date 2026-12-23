import { sampleAt } from './geometry.ts'
import type { LipSample } from './model.ts'

// Distances are fractions of the measured span between the outer eye corners.
const narrow = 0.025
const open = 0.065

export function opening(sample?: LipSample | null) {
  if (!sample) return 'unmeasured'
  return sample.open <= narrow ? 'narrow' : sample.open >= open ? 'open' : 'parted'
}

// Find a brief narrowing with a visible opening on both sides. All distances
// are fractions of the outer eye span. This is a visual cue, not recognition
// of a consonant, a word, or whether the lips physically touched.
function adjacentOpening(picture: readonly LipSample[], i: number, step: -1 | 1) {
  const origin = picture[i].t
  for (let j = i + step; picture[j]; j += step) {
    const p = picture[j], prev = picture[j - step]
    if (Math.abs(p.t - origin) > 250 || Math.abs(p.t - prev.t) > 90 ||
        (step === 1 ? p.gapBefore || prev.gapAfter : p.gapAfter || prev.gapBefore)) break
    if (p.open >= open) return j
  }
}

function* narrowFrames(picture: readonly LipSample[]) {
  for (let i = 1; i + 1 < picture.length; i++) {
    const p = picture[i]
    if (p.open > narrow || p.gapBefore || p.gapAfter) continue
    // Isolated single-frame dips are often detection noise.
    if (![picture[i - 1], picture[i + 1]].some(s => s.open <= narrow && Math.abs(s.t - p.t) <= 75)) continue
    const from = adjacentOpening(picture, i, -1)
    if (from === undefined || adjacentOpening(picture, i, 1) === undefined) continue
    // Seek just inside this frame to avoid rounding down to its predecessor.
    const t = Math.round(p.t + Math.min(10, (picture[i + 1].t - p.t) / 3))
    yield { p, t, from }
  }
}

/** One moment per closing movement, fixed before any new take is made.
 * Choose a measured frame near the middle. A tiny bounce below the open
 * threshold cannot create a second cue without an intervening opening. */
export function closureCues(picture: readonly LipSample[]) {
  const groups = new Map<number, number[]>()
  for (const { t, from } of narrowFrames(picture)) {
    if (!groups.has(from)) groups.set(from, [])
    groups.get(from)!.push(t)
  }
  return Array.from(groups.values(), times => times[Math.floor((times.length - 1) / 2)])
}

/** Inspect an original-picture closure where the raw take is more open.
 * Selecting by raw difference alone keeps the frame independent of the
 * suggested edit, manual nudges and the timing currently being auditioned. */
export function closureTime(picture: readonly LipSample[], raw: readonly LipSample[], duration = Infinity) {
  let largest = 0.04
  let selected: number | undefined
  for (const { p, t } of narrowFrames(picture)) {
    if (t >= duration) continue
    const other = sampleAt(raw, t, 45)
    if (!other || other.gapBefore || other.gapAfter || other.open - p.open <= largest) continue
    largest = other.open - p.open
    selected = t
  }
  return selected
}
