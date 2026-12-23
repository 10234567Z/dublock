import assert from 'node:assert/strict'
import test from 'node:test'
import { muxTake, shiftPcm, wavBlob } from '../src/media/export.ts'

test('fractional shifts preserve waveform and spacing on the nearest sample grid', () => {
  const samples = new Float32Array(4410)
  samples.set([0.5, -0.75, 1], 900)
  samples[3500] = -1
  const original = samples.slice()
  for (const [ms, offset] of [[10.5, 463], [-10.5, -463], [0, 0]]) {
    const shifted = shiftPcm({ samples, sampleRate: 44100 }, ms, 110)
    const expected = new Float32Array(4851)
    expected.set([0.5, -0.75, 1], 900 + offset)
    expected[3500 + offset] = -1
    assert.equal(shifted.sampleRate, 44100)
    assert.deepEqual(shifted.samples, expected)
  }
  assert.deepEqual(samples, original)
})

test('cuts and internal joins with silence have short ramps and exact clip length', () => {
  const take = { sampleRate: 48000, samples: new Float32Array(4800).fill(1) }
  for (const [shift, start, end] of [[25, 1200, 4800], [-25, 0, 3600]]) {
    const { samples } = shiftPcm(take, shift, 100)
    assert.equal(samples.length, 4800)
    assert.ok(samples.slice(0, start + 1).every(v => v === 0))
    assert.ok(samples.slice(end - 1).every(v => v === 0))
    assert.ok(samples.slice(start + 144, end - 144).every(v => v === 1))
    assert.ok(samples.every((v, i) => i === 0 || Math.abs(v - samples[i - 1]) < 0.012))
  }
  for (const shift of [-200, 100]) {
    assert.deepEqual(shiftPcm(take, shift, 80).samples, new Float32Array(3840))
  }
  assert.equal(shiftPcm(take, 0, 0).samples.length, 0)
  assert.throws(() => shiftPcm(take, NaN, 10), RangeError)
  assert.throws(() => shiftPcm(take, 0, -1), RangeError)
})

test('WAV declares its true duration and writes saturated little-endian mono PCM', async () => {
  const samples = Float32Array.of(-2, -1, -0.5, 0, 0.5, 1, 2)
  const blob = wavBlob({ samples, sampleRate: 44100 })
  assert.equal(blob.type, 'audio/wav')
  const bytes = Buffer.from(await blob.arrayBuffer())
  assert.equal(bytes.length, 58)
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4), 50)
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(bytes.readUInt32LE(16), 16)
  assert.equal(bytes.readUInt16LE(20), 1)
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.equal(bytes.readUInt32LE(24), 44100)
  assert.equal(bytes.readUInt32LE(28), 88200)
  assert.equal(bytes.readUInt16LE(32), 2)
  assert.equal(bytes.readUInt16LE(34), 16)
  assert.equal(bytes.toString('ascii', 36, 40), 'data')
  assert.equal(bytes.readUInt32LE(40), 14)
  assert.deepEqual(Array.from(samples, (_, i) => bytes.readInt16LE(44 + 2 * i)),
    [-32768, -32768, -16384, 0, 16384, 32767, 32767])
})

test('MP4 cancellation and invalid media never return a partial export', async () => {
  const take = { sampleRate: 48000, samples: new Float32Array(4800) }
  const source = new Blob(['unrecognized'])
  const progress: number[] = []
  const report = (n: number) => progress.push(n)
  await assert.rejects(muxTake(source, take, report, AbortSignal.abort()), { name: 'AbortError' })
  assert.deepEqual(progress, [])
  await assert.rejects(muxTake(source, take, report), /H\.264.*WAV/)
  assert.deepEqual(progress, [0])
})
