import test from 'node:test'
import assert from 'node:assert/strict'
import { localHost } from '../server/bridge.ts'
import { pack, unpack } from '../src/tracking/wire.ts'

test('the local bridge accepts only an explicit loopback authority', () => {
  for (const h of ['localhost', 'localhost:5000', 'my.localhost:4173', '127.0.0.1:4173.evil', undefined]) {
    assert.equal(localHost(h, 4173), false)
  }
  assert(localHost('localhost:4173', 4173))
  assert(localHost('127.0.0.1:4173', 4173))
})

test('packed frame validation covers slices, bad lengths, dimensions and timestamps', () => {
  const image = { width: 160, height: 90, data: new Uint8ClampedArray(160 * 90 * 4).fill(71) } as ImageData
  const bytes = pack(image, -610.291)
  const buffer = Buffer.concat([Buffer.from([1]), bytes]).subarray(1)
  const f = unpack(buffer)!
  assert.equal(f.t, -610.291)
  assert.equal(f.width, 160)
  assert.equal(f.height, 90)
  assert(f.rgba.every(v => v === 71))
  assert.equal(unpack(bytes.subarray(0, 8)), null)
  assert.equal(unpack(bytes.subarray(0, -1)), null)
  assert.equal(unpack(pack(image, NaN)), null)
  assert.equal(unpack(pack({ ...image, width: 3000 }, 1)), null)
})
