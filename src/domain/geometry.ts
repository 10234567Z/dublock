import type { LipSample } from './model.ts'

type Point = { x: number; y: number }
const outer = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
const inner = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
const indices = [...outer, ...inner]
export const outerLength = outer.length * 2

/** Both trackers use the 478-point mesh. Input must be in square pixels;
 * consuming normalized x,y directly would change opening with aspect ratio.
 * Return only the two lip rings and two ratios. Never retain a whole mesh. */
export function lips(points: readonly Point[], width: number, height: number, t: number): LipSample | null {
  if (!Number.isFinite(t) || width <= 0 || height <= 0 || points.length < 468) return null
  const inView = (i: number) => {
    const p = points[i]
    return p && p.x > 0 && p.y > 0 && p.x < width && p.y < height
  }
  if (![33, 263, 1].every(inView) || !indices.every(inView)) return null
  const distance = (i: number, j: number) =>
    Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)
  const scale = distance(33, 263)
  if (scale < 36) return null
  const cos = (points[263].x - points[33].x) / scale
  const sin = (points[263].y - points[33].y) / scale
  const nose = ((points[1].x - points[33].x) * cos + (points[1].y - points[33].y) * sin) / scale
  // At a severe yaw the far corner is occluded and width is unreliable.
  if (Math.abs(nose - 0.5) > 0.32) return null
  const w = distance(61, 291) / scale
  const open = (distance(13, 14) + distance(82, 87) + distance(312, 317)) / (3 * scale)
  if (w < 0.2 || w > 1.25 || open > 0.8) return null
  const cx = (points[61].x + points[291].x) / 2
  const cy = (points[13].y + points[14].y) / 2
  const contour = indices.flatMap(i => {
    const dx = (points[i].x - cx) / scale
    const dy = (points[i].y - cy) / scale
    return [dx * cos + dy * sin, -dx * sin + dy * cos]
  })
  const anchor = { x: cx / width, y: cy / height, scale: scale / width, roll: Math.atan2(sin, cos) }
  return { t, open, width: w, contour, anchor }
}

/** Clip-clock nearest measured observation. A stale face must disappear. */
export function sampleAt(samples: readonly LipSample[], t: number, tolerance = 68): LipSample | null {
  let a = 0, b = samples.length
  while (a < b) {
    const mid = (a + b) >>> 1
    if (samples[mid].t < t) a = mid + 1
    else b = mid
  }
  const before = samples[a - 1], after = samples[a]
  const sample = before && (!after || t - before.t < after.t - t) ? before : after
  return sample && Math.abs(sample.t - t) <= tolerance ? sample : null
}

export function sizeForTracking(width: number, height: number) {
  const scale = Math.min(640 / Math.max(width, height), 1)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}
