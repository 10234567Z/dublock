import assert from 'node:assert/strict'
import test from 'node:test'
import { activeShift, clock, cue, cutWarning, makeTake, shiftLabel } from '../src/domain/take.ts'

test('a suggestion never changes the audible edit until selected', () => {
  const take = makeTake([], 2000, 1, 'rehearsal', [])
  assert.equal(take.match.verdict, 'unmeasured')
  take.edit = 120
  assert.equal(activeShift(take), 0)
  take.adjusted = true
  assert.equal(activeShift(take), 120)
  assert.equal(cue([], [], 1800), null)
})

test('warn when a shift cuts audible head or tail material', () => {
  const pcm = { samples: new Float32Array(1400), sampleRate: 1000 }
  pcm.samples[101] = -0.04
  pcm.samples[1280] = 0.4
  assert(!cutWarning(pcm, 80, 1400))
  assert(cutWarning(pcm, 120, 1400))
  assert(cutWarning(pcm, -115, 1400))
  assert(cutWarning(pcm, 0, 1200))
  assert.equal(shiftLabel(120), '+120 ms')
  assert.equal(shiftLabel(-60), '−60 ms')
  assert.equal(clock(4996), '05.00')
})
