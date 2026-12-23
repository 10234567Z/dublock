import assert from 'node:assert/strict'
import test from 'node:test'
import { align } from '../src/domain/alignment.ts'
import type { LipSample } from '../src/domain/model.ts'

function trace(duration: number, fps: number, delay = (_t: number) => 0): LipSample[] {
  const frames = []
  for (let i = 0; i * 1000 / fps < duration; i++) {
    const t = i * 1000 / fps + 4 * Math.sin(i)
    const u = t + delay(t)
    frames.push({
      t, contour: [],
      open: 0.09 + 0.04 * Math.sin(u / 56) + 0.03 * Math.sin(u / 127) + 0.018 * Math.cos(u / 33),
      width: 0.7 + 0.03 * Math.sin(u / 83) + 0.04 * Math.sin(u / 151),
    })
  }
  return frames
}

const ref = trace(4000, 25)

test('a late filmed take keeps its last phrase after an earlier shift', () => {
  const longer = trace(4800, 25, () => -660)
  const result = align(ref, longer, 4000)
  assert.equal(result.shiftMs, -660)
  assert.equal(result.verdict, 'match')
  assert.ok(result.coverage > 0.98)
  assert.equal(result.windows.at(-1)?.shiftMs, -660)
})

for (const delay of [-260, 0, 180]) {
  test(`playback delay ${delay} ms across camera rates and mouth sizes`, () => {
    const take = trace(4000, 15, () => delay).map((s, i) => ({
      ...s, open: 0.7 * s.open + 0.015, width: 1.2 * s.width + (i === 21 ? 1 : 0),
    }))
    const result = align(ref, take, 4000)
    assert.equal(result.verdict, 'match', JSON.stringify(result))
    assert.ok(Math.abs(result.shiftMs - delay) <= 20)
    assert.ok(result.score > 0.9 && result.score <= 1)
    assert.ok(Math.abs(result.coverage - (1 - Math.abs(delay) / 4000)) < 0.03)
    assert.equal(result.windows.length, 4)
    assert.ok(result.windows.every(w => w.shiftMs !== null && Math.abs(w.shiftMs - delay) <= 40))
  })
}

test('a short clip can be timed from width alone', () => {
  const flat = (s: LipSample) => ({ ...s, open: 0.01 })
  const result = align(trace(1200, 30).map(flat), trace(1200, 20, () => -120).map(flat), 1200)
  assert.equal(result.verdict, 'match')
  assert.ok(Math.abs(result.shiftMs + 120) <= 20)
})

test('drifting speech needs review even if the individual phrases fit', () => {
  const result = align(ref, trace(4000, 30, t => t < 2000 ? -60 : 60), 4000)
  assert.equal(result.verdict, 'review', JSON.stringify(result))
  assert.match(result.reason, /pace/)
  assert.ok(result.windows[0].shiftMs! < 0)
  assert.ok(result.windows[3].shiftMs! > 0)
})

test('large gradual drift is visible even when the global fit is weak', () => {
  const result = align(ref, trace(4000, 30, t => (t - 2000) * 0.12), 4000)
  assert.equal(result.verdict, 'review')
  assert.equal(result.shiftMs, 0)
  assert.match(result.reason, /pace/)
})

test('a missing stretch is neither filled nor scored as a closed mouth', () => {
  const result = align(ref, ref.filter(s => s.t < 850 || s.t > 2150), 4000)
  assert.equal(result.verdict, 'review')
  assert.ok(result.coverage > 0.65 && result.coverage < 0.71)
  assert.equal(result.windows[1].shiftMs, null)
  assert.equal(result.windows[1].score, 0)
})

test('frequent tracker resets break motion comparisons even below the interpolation limit', () => {
  const interrupted = ref.map((s, i) => ({
    ...s, gapBefore: i % 2 === 0, gapAfter: i % 2 === 1,
  }))
  const result = align(ref, interrupted, 4000)
  assert.equal(result.verdict, 'unmeasured')
  assert.equal(result.shiftMs, 0)
  assert.ok(result.coverage < .55)
})

test('no inferred correction from gaps, jitter, or a still face', () => {
  for (const take of [[], ref.slice(0, 30), ref.map(s => ({ ...s, open: 0, width: 0.7 + 0.002 * Math.sin(s.t) }))]) {
    const result = align(ref, take, 4000)
    assert.equal(result.verdict, 'unmeasured')
    assert.equal(result.shiftMs, 0)
    assert.equal(result.score, 0)
  }
})

test('repeated motion has multiple plausible offsets despite high similarity', () => {
  const repeated = (offset: number) => ref.map(s => ({
    ...s, open: 0.05 + 0.04 * Math.sin((s.t + offset) * Math.PI / 200), width: 0.7,
  }))
  const result = align(repeated(0), repeated(160), 4000)
  assert.equal(result.verdict, 'review')
  assert.equal(result.shiftMs, 0)
  assert.ok(result.score > 0.95)
})
