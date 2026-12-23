import assert from 'node:assert/strict'
import test from 'node:test'
import { joinMic } from '../src/media/mic.ts'

test('microphone blocks are aligned to the first picture frame and gaps stay silent', () => {
  const a = { frame: 98, samples: Float32Array.of(2, 3, 4, 5) }
  const b = { frame: 104, samples: Float32Array.of(6, 7, 8, 9) }
  const c = { frame: 120, samples: Float32Array.of(11) }
  const pcm = joinMic([a, c, b], 1000, 100, 7)
  assert.deepEqual([...pcm.samples], [4, 5, 0, 0, 6, 7, 8])
})
