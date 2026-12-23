import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BlobSource, Input, MP4 } from 'mediabunny'
import { muxTake } from '../src/media/export.ts'
import { checkPresentation, PresentationError } from '../src/media/presentation.ts'

// The published shot has one chunk, 28 fps, a 28 kHz track clock and a
// two-frame composition offset. Keep every sample in place relative to mdat.
function edited(entries: [durationMs: number, mediaTime: number, rate?: number][], wide = false) {
  const bytes = readFileSync('public/examples/line/shot.mp4')
  const list = bytes.indexOf('elst')
  const chunk = bytes.indexOf('stco')
  assert.equal(bytes.readUInt32BE(list - 4), 28)
  assert.equal(bytes.readUInt32BE(chunk + 8), 1)
  const stride = wide ? 20 : 12
  const data = Buffer.alloc(entries.length * stride)
  const growth = data.length - 12
  for (const type of ['moov', 'trak', 'edts', 'elst']) {
    const offset = bytes.indexOf(type) - 4
    bytes.writeUInt32BE(bytes.readUInt32BE(offset) + growth, offset)
  }
  bytes.writeUInt32BE(bytes.readUInt32BE(chunk + 12) + growth, chunk + 12)
  bytes[list + 4] = Number(wide)
  bytes.writeUInt32BE(entries.length, list + 8)
  const total = entries.reduce((sum, [duration]) => sum + duration, 0)
  bytes.writeUInt32BE(total, bytes.indexOf('mvhd') + 20)
  bytes.writeUInt32BE(total, bytes.indexOf('tkhd') + 24)
  entries.forEach(([duration, time, rate = 1], index) => {
    const offset = index * stride
    if (wide) {
      data.writeBigUInt64BE(BigInt(duration), offset)
      data.writeBigInt64BE(BigInt(time), offset + 8)
    } else {
      data.writeUInt32BE(duration, offset)
      data.writeInt32BE(time, offset + 4)
    }
    data.writeInt32BE(rate * 65536, offset + stride - 4)
  })
  return new Blob([bytes.subarray(0, list + 12), data, bytes.subarray(list + 24)])
}

async function inspect(file: Blob, expectedEnd?: number) {
  const input = new Input({ source: new BlobSource(file), formats: [MP4] })
  try {
    const video = await input.getPrimaryVideoTrack()
    assert.ok(video)
    if (expectedEnd) assert.equal(await video.computeDuration(), expectedEnd)
    await checkPresentation(file, video)
  } finally {
    input.dispose()
  }
}

test('a 1.5 s presentation still has 58 packets; reject it before analysis or direct export', async () => {
  const file = edited([[1500, 2000]])
  await assert.rejects(inspect(file, 58 / 28), PresentationError)
  const take = { sampleRate: 48000, samples: new Float32Array(72000) }
  await assert.rejects(muxTake(file, take), /Re-encode just the visible section/)
})

test('reject start trims, including one masked by an empty edit, multiple media edits and dwell', async () => {
  await assert.rejects(inspect(edited([[1572, 16000]])), PresentationError)
  await assert.rejects(inspect(edited([[500, -1], [1572, 16000]], true)), PresentationError)
  await assert.rejects(inspect(edited([[2072, 2000], [500, 2000]])), PresentationError)
  await assert.rejects(inspect(edited([[2072, 2000, 0]])), PresentationError)
  await assert.rejects(inspect(edited([[1500, 2000]], true)), PresentationError)
})

test('allow B-frame compensation, leading delays, movie-clock rounding and separate AAC priming', async () => {
  await inspect(edited([[2071, 2000]]))
  await inspect(edited([[200, -1], [2072, 2000]], true))
  for (const name of ['line/shot', 'line/take', 'line/raw', 'line/corrected', 'pace/shot', 'pace/take']) {
    await inspect(new Blob([readFileSync(`public/examples/${name}.mp4`)]))
  }
})

test('box inspection bounds reads and rejects invalid or excessive boxes', async () => {
  const source = edited([[2072, 2000]])
  const input = new Input({ source: new BlobSource(source), formats: [MP4] })
  try {
    const video = await input.getPrimaryVideoTrack()
    assert.ok(video)
    const invalid = new Blob([Buffer.from('000000016d6f6f76ffffffffffffffff', 'hex')])
    await assert.rejects(checkPresentation(invalid, video), PresentationError)
    let reads = 0
    class CountingBlob extends Blob {
      override slice(start = 0, end = this.size) {
        assert.ok(end - start <= 64)
        reads++
        return super.slice(start, end)
      }
    }
    const excess = new CountingBlob([Buffer.from('0000000866726565'.repeat(300), 'hex'), source])
    await assert.rejects(checkPresentation(excess, video), PresentationError)
    assert.ok(reads > 0 && reads <= 256)
  } finally {
    input.dispose()
  }
})
