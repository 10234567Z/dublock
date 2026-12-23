import test from 'node:test'
import assert from 'node:assert/strict'
import { lips, sampleAt, sizeForTracking } from '../src/domain/geometry.ts'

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
