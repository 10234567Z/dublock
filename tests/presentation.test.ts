import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { AudioBufferSink, BlobSource, Input, MP4 } from 'mediabunny'
import { muxTake } from '../src/media/export.ts'
import { checkPresentation, PresentationError } from '../src/media/presentation.ts'
import { readVoice } from '../src/media/voice.ts'

// The published shot has one chunk, 28 fps, a 28 kHz track clock and a
// two-frame composition offset. Keep every sample in place relative to mdat.
function edited(entries: [durationMs: number, mediaTime: number, rate?: number][], wide = false, audio = false) {
  const bytes = readFileSync(`public/examples/line/${audio ? 'take' : 'shot'}.mp4`)
  const track = audio ? bytes.lastIndexOf('trak') : bytes.indexOf('trak')
  const list = bytes.indexOf('elst', track)
  assert.equal(bytes.readUInt32BE(list - 4), 28)
  const stride = wide ? 20 : 12
  const data = Buffer.alloc(entries.length * stride)
  const growth = data.length - 12
  for (const type of ['moov', 'trak', 'edts', 'elst']) {
    const offset = bytes.indexOf(type, type === 'moov' ? 0 : track) - 4
    bytes.writeUInt32BE(bytes.readUInt32BE(offset) + growth, offset)
  }
  for (let chunk = bytes.indexOf('stco'); chunk >= 0; chunk = bytes.indexOf('stco', chunk + 4)) {
    for (let i = 0; i < bytes.readUInt32BE(chunk + 8); i++) {
      const pos = chunk + 12 + 4 * i
      bytes.writeUInt32BE(bytes.readUInt32BE(pos) + growth, pos)
    }
  }
  bytes[list + 4] = Number(wide)
  bytes.writeUInt32BE(entries.length, list + 8)
  const total = entries.reduce((sum, [duration]) => sum + duration, 0)
  if (!audio) bytes.writeUInt32BE(total, bytes.indexOf('mvhd') + 20)
  bytes.writeUInt32BE(total, bytes.indexOf('tkhd', track) + 24)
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

test('keep AAC priming and hidden tail out of PCM even when buffers straddle both edits', async t => {
  const file = edited([[200, -1], [900, 1024]], true, true)
  const input = new Input({ source: new BlobSource(file), formats: [MP4] })
  try {
    const audio = await input.getPrimaryAudioTrack()
    assert.ok(audio)
    assert.ok(await audio.computeDuration() > 2)
    t.mock.method(audio, 'canDecode', async () => true)
    // Node has no WebCodecs. Simulate decoded AAC buffers at the actual track timestamps.
    t.mock.method(AudioBufferSink.prototype, 'buffers', async function* (from: number, to: number) {
      assert.equal(from, 0.2)
      assert.equal(to, 1.1)
      const data = new Float32Array(1024).fill(1)
      const buffer = { sampleRate: 44100, length: 1024, numberOfChannels: 1, getChannelData: () => data }
      for (let i = -1024; i < 44100; i += 1024) yield { buffer, timestamp: 0.2 + i / 44100 }
    })
    const pcm = await readVoice(file, audio, 0.1, 2, new AbortController().signal)
    assert.equal(pcm.samples.length, 88200)
    assert.deepEqual(pcm.samples, new Float32Array(88200).fill(1, 4410, 44100))
  } finally {
    input.dispose()
  }
})

test('unsupported audio edits block replacement only; the video is still usable as a reference', async () => {
  const file = edited([[900, 1024], [400, 70000]], false, true)
  await inspect(file)
  const input = new Input({ source: new BlobSource(file), formats: [MP4] })
  try {
    const audio = await input.getPrimaryAudioTrack()
    assert.ok(audio)
    await assert.rejects(readVoice(file, audio, 0, 2, new AbortController().signal), PresentationError)
  } finally {
    input.dispose()
  }
})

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
