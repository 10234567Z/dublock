import assert from 'node:assert/strict'
import test from 'node:test'
import { checkRecording, joinMic } from '../src/media/mic.ts'
import { waitForMedia } from '../src/media/devices.ts'

test('microphone blocks are aligned to the first picture frame and gaps stay silent', () => {
  const a = { frame: 98, samples: Float32Array.of(2, 3, 4, 5) }
  const b = { frame: 104, samples: Float32Array.of(6, 7, 8, 9) }
  const c = { frame: 120, samples: Float32Array.of(11) }
  const pcm = joinMic([a, c, b], 1000, 100, 7)
  assert.deepEqual([...pcm.samples], [4, 5, 0, 0, 6, 7, 8])
})

test('a recording tolerates small edge differences and ignores extra blocks outside the shot', () => {
  const block = (frame: number) => ({ frame, samples: new Float32Array(100) })
  const blocks = Array.from({ length: 20 }, (_, i) => block(100 * i))
  checkRecording(blocks, 1000, 150, 1500)
  checkRecording(blocks, 1000, -8, 2020)
})

test('missing input or a short audio clock cannot silently shift or truncate a take', () => {
  const block = (frame: number, length: number) => ({ frame, samples: new Float32Array(length) })
  for (const blocks of [
    [],
    [block(200, 1800)],
    [block(0, 1820)],
    [block(0, 800), block(810, 1190)],
    [block(0, 1980), block(1990, 10)],
  ]) assert.throws(() => checkRecording(blocks, 1000, 0, 2000), /interrupted/)
})

test('a stalled browser operation can time out or be cancelled before it settles', async () => {
  const job = new AbortController()
  const pending = Promise.withResolvers<void>()
  await assert.rejects(waitForMedia(pending.promise, job.signal, 'Timed out', 5), /Timed out/)
  const operation = waitForMedia(pending.promise, job.signal, 'Timed out')
  job.abort()
  await assert.rejects(operation, { name: 'AbortError' })
  pending.reject(new Error('Late failure'))
})
