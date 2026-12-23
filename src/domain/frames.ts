// Video players hold each frame from its presentation time to the next one.
// Keep this clock separate from the (possibly sparser) face measurements.
export function frameIndex(starts: readonly number[], time: number) {
  let lo = 0, hi = starts.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (starts[mid] <= time) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

/** Seek at millisecond precision, just inside the target frame. Round toward
 * the future so e.g. a 28 fps frame at 71.429 ms isn't sought at 71 ms. */
export function stepFrame(starts: readonly number[], time: number, direction: -1 | 1, duration: number) {
  const current = time >= duration ? starts.length : frameIndex(starts, time)
  const target = current + direction
  if (target <= 0) return 0
  if (target >= starts.length) return duration
  const start = starts[target]
  const next = starts[target + 1] ?? duration
  return Math.min(Math.ceil(start), (start + next) / 2, duration)
}

/** Chromium can display the previous frame when seeking to 1.001 s at
 * 30000/1001 fps, even when currentTime reads 1.001. Land two microseconds
 * inside the frame after truncation. Never change the edit or export clock. */
export function seekSeconds(startSeconds: number, timeMs: number) {
  const us = Math.round(startSeconds * 1e6 + timeMs * 1000)
  return us ? (us + 2.5) / 1e6 : 0
}
