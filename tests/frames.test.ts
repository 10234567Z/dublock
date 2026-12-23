import assert from 'node:assert/strict'
import test from 'node:test'
import { frameIndex, seekSeconds, stepFrame } from '../src/domain/frames.ts'

test('frame stepping follows variable presentation times, including untracked frames and the ends', () => {
  const starts = [0, 16.7, 33.2, 125, 326.01, 350]
  assert.equal(frameIndex(starts, 124.9), 2)
  assert.equal(frameIndex(starts, 125), 3)
  assert.equal(frameIndex(starts, 247), 3)
  assert.equal(frameIndex(starts, 400), 5)
  assert.equal(stepFrame(starts, 0, -1, 400), 0)
  assert.equal(stepFrame(starts, 399, 1, 400), 400)
  assert.equal(stepFrame(starts, 400, -1, 400), 350)
  assert.equal(stepFrame(starts, 400, 1, 400), 400)
  assert.equal(stepFrame(starts, 298, -1, 400), 34)
  assert.equal(stepFrame(starts, 298, 1, 400), 327)
  assert.equal(frameIndex([], 0), -1)
})

test('each step hits exactly one picture at common fractional frame rates', () => {
  for (const rate of [23.976, 25, 28, 29.97, 59.94, 120]) {
    const starts = Array.from({ length: 180 }, (_, i) => i * 1000 / rate)
    const end = Math.round(starts.length * 1000 / rate)
    let position = 0
    for (let i = 1; i < starts.length; i++) {
      position = stepFrame(starts, position, 1, end)
      assert.equal(frameIndex(starts, position), i)
    }
    for (let i = starts.length - 2; i >= 0; i--) {
      position = stepFrame(starts, position, -1, end)
      assert.equal(frameIndex(starts, position), i)
    }
  }
})

test('conversion to the browser seek clock cannot round a millisecond boundary down one frame', () => {
  for (const start of [0, .233, 1.001]) {
    for (let t = 0; t <= 15000; t++) {
      const base = Math.round(start * 1e6) + t * 1000
      assert.equal(Math.trunc(seekSeconds(start, t) * 1e6), base ? base + 2 : 0)
    }
  }
})
