import test from 'node:test'
import assert from 'node:assert/strict'
import { LipSeries, lips, sampleAt, sizeForTracking } from '../src/domain/geometry.ts'

function mesh() {
  const face = Array.from({ length: 478 }, () => ({ x: 140, y: 165 }))
  face[33] = { x: 90, y: 100 }
  face[263] = { x: 190, y: 100 }
  face[1] = { x: 140, y: 130 }
  face[61] = { x: 110, y: 165 }
  face[291] = { x: 170, y: 165 }
  for (const i of [13, 82, 312]) face[i].y = 160
  for (const i of [14, 87, 317]) face[i].y = 170
  return face
}

test('distances use eye scale and contours are relative to the mouth', () => {
  const p = mesh()
  const a = lips(p, 320, 240, 101)!
  assert.equal(a.open, 0.1)
  assert.equal(a.width, 0.6)
  assert.equal(a.contour.length, 80)
  const b = lips(p.map(({ x, y }) => ({ x: x * 2 + 32, y: y * 2 - 7 })), 640, 480, 101)!
  assert.deepEqual(b.contour, a.contour)
  assert.deepEqual(a.anchor, { x: 140 / 320, y: 165 / 240, scale: 100 / 320, roll: 0 })
  assert.deepEqual(b.anchor, { x: 312 / 640, y: 323 / 480, scale: 200 / 640, roll: 0 })
  assert.equal(lips(p.map(({ x, y }) => ({ x: 300 - y, y: x })), 320, 240, 101)?.width, a.width)
})

test('missing points, offscreen lips, distance and extreme yaw abstain', () => {
  assert.equal(lips([], 320, 240, 0), null)
  const p = mesh()
  p[1].x = 94
  assert.equal(lips(p, 320, 240, 0), null)
  assert.equal(lips(mesh(), 162, 240, 0), null)
  assert.equal(lips(mesh().map(({ x, y }) => ({ x: x / 4, y: y / 4 })), 320, 240, 0), null)
  assert.deepEqual(sizeForTracking(1080, 1920), { width: 360, height: 640 })
})

test('a tracking gap stays blank between the nearest measured samples', () => {
  const points = [0, 40, 80, 480].map(t => lips(mesh(), 320, 240, t)!)
  assert.equal(sampleAt(points, 59)?.t, 40)
  assert.equal(sampleAt(points, 60)?.t, 80)
  assert.equal(sampleAt(points, 500)?.t, 480)
  assert.equal(sampleAt(points, 200), null)
  assert.equal(sampleAt([], 4), null)
})

test('a late reset separates nearby samples without inventing a lip measurement', () => {
  const series = new LipSeries()
  const sample = lips(mesh(), 320, 240, 123)!
  for (const t of [0, 99, 132]) series.add(t, sample)
  series.add(33, null)
  assert.equal(sampleAt(series.samples, 15), null)
  assert.equal(sampleAt(series.samples, 81), null)
  series.add(66, sample)
  series.add(99, sample) // duplicate timestamp
  assert.deepEqual(series.samples.map(s => s.t), [0, 66, 99, 132])
  assert.ok(series.samples[0].gapAfter && series.samples[1].gapBefore)
  assert.ok(!series.samples[2].gapBefore)
  assert.equal(sampleAt(series.samples, 0)?.t, 0)
  assert.equal(sampleAt(series.samples, 33), null)
  assert.equal(sampleAt(series.samples, 55), null)
  assert.equal(sampleAt(series.samples, 67)?.t, 66)
  assert.equal(series.samples[0].anchor, undefined)
  const picture = new LipSeries(true)
  picture.add(0, sample)
  assert.deepEqual(picture.samples[0].anchor, sample.anchor)
  assert.equal(sample.gapAfter, undefined)
})

test('a blocking correction removes an observation and wins against a repeated reading', () => {
  const point = lips(mesh(), 320, 240, 0)!
  for (const reversed of [true, false]) {
    const series = new LipSeries()
    for (const t of [40, 120]) series.add(t, point)
    for (const sample of reversed ? [point, null] : [null, point]) series.add(80, sample)
    series.add(80, null)
    assert.deepEqual(series.samples.map(s => s.t), [40, 120])
    assert.equal(series.samples[0].gapAfter, true)
    assert.equal(series.samples[1].gapBefore, true)
    assert.equal(sampleAt(series.samples, 80), null)
  }
})
