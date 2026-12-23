import assert from 'node:assert/strict'
import test from 'node:test'
import { activeShift, clock, cue, makeTake, rehearsalHint, shiftLabel, takeSample, timingChoice, timingHint, trimNotice } from '../src/domain/take.ts'
import { placement } from '../src/domain/placement.ts'
import { shiftPcm } from '../src/media/export.ts'

test('a suggestion never changes the audible edit until selected', () => {
  const take = makeTake([], 2000, 1, 'rehearsal', [])
  assert.equal(take.match.verdict, 'unmeasured')
  take.edit = 120
  assert.equal(activeShift(take), 0)
  take.adjusted = true
  assert.equal(activeShift(take), 120)
  assert.equal(cue([], [], 1800), null)
})

test('displayed take contours stop at the actual replacement boundaries after a timing change', () => {
  const samples = [0, 1380].map(t => ({ t, open: .12, width: .65, contour: [] }))
  const pcm = { sampleRate: 44100, samples: new Float32Array(44100 * 1.4) }
  const take = makeTake([], 2000, 1, 'file', samples, pcm)
  assert.equal(takeSample(take, 0), samples[0])
  assert.equal(takeSample(take, 1400), null)
  take.adjusted = true
  take.edit = 80
  assert.equal(takeSample(take, 79), null)
  assert.equal(takeSample(take, 80), samples[0])
  assert.equal(takeSample(take, 1479), samples[1])
  assert.equal(takeSample(take, 1480), null)
  take.edit = -120
  assert.equal(takeSample(take, 1279), samples[1])
  assert.equal(takeSample(take, 1280), null)
  const rehearsal = makeTake([], 1400, 2, 'rehearsal', samples)
  assert.equal(takeSample(rehearsal, 1400), null)
})

test('silent and quiet cuts disclose both ends, including overflow at raw timing', () => {
  const pcm = { samples: new Float32Array(1400), sampleRate: 1000 }
  assert.equal(trimNotice(undefined, -80, 1200), null)
  assert.equal(trimNotice(pcm, 80, 1480), null)
  assert.equal(trimNotice(pcm, 0, 1200), 'Export trims 200 ms from the end of the take.')
  pcm.samples[101] = 0.0001
  assert.equal(trimNotice(pcm, -115, 1400), 'Export trims 115 ms from the start of the take.')
  assert.equal(trimNotice(pcm, -115, 1200), 'Export trims 115 ms from the start and 85 ms from the end of the take.')
})

test('trim boundaries agree with exported samples even at half-sample ties and complete cuts', () => {
  // A low test rate makes the 3 ms export fades zero samples long.
  const pcm = { samples: Float32Array.from([1, 2, 3, 4, 5, 6]), sampleRate: 100 }
  for (const duration of [0, 14, 15, 54, 55, 100]) {
    for (const shift of [-100, -15, -5, 0, 5, 15, 100]) {
      const { head, tail } = placement(pcm, shift, duration)
      const kept = shiftPcm(pcm, shift, duration).samples.filter(Boolean)
      assert.deepEqual(pcm.samples.slice(head, pcm.samples.length - tail), kept)
      assert.equal(head + tail + kept.length, pcm.samples.length)
    }
  }
  assert.equal(placement(pcm, -100, 54).head, 6)
  assert.equal(placement(pcm, 100, 54).tail, 6)
  const oneExtra = { samples: new Float32Array(44101), sampleRate: 44100 }
  assert.equal(trimNotice(oneExtra, 0, 1000), 'Export trims <1 ms from the end of the take.')
})

test('ambiguous offsets are withheld, distinct from a suggested zero or manual edit', () => {
  const repeated = Array.from({ length: 100 }, (_, i) => ({
    t: i * 40, open: 0.05 + 0.04 * Math.sin(i * Math.PI / 5), width: 0.7, contour: [],
  }))
  const take = makeTake(repeated, 4000, 1, 'file', repeated)
  assert.match(timingHint(take.match), /Several offsets fit.*No shift suggested/)
  assert.doesNotMatch(rehearsalHint(take.match), /listen|ear|suggested/i)
  assert.equal(timingChoice(take), 'Raw · 0 ms')
  assert.equal(timingChoice({ ...take, adjusted: true, edit: 10 }), 'Manual · +10 ms')
  assert.match(timingHint({ ...take.match, verdict: 'match' }), /Suggested: keep raw timing/)
})

test('silent coaching distinguishes early and late movement and withholds ambiguous directions', () => {
  const base = makeTake([], 2000, 1, 'rehearsal', []).match
  const result = (shiftMs: number) => rehearsalHint({ ...base, shiftMs, verdict: 'match' })
  assert.match(result(240), /240 ms early.*later/)
  assert.match(result(-140), /140 ms late.*earlier/)
  assert.match(result(-40), /40 ms late.*Keep this rhythm/)
  assert.match(result(0), /same rhythm/)
  assert.equal(rehearsalHint(base), base.reason)
  const review = rehearsalHint({ ...base, shiftMs: 100, verdict: 'review', reason: 'The pace changes.' })
  assert.match(review, /pace changes.*outlines/)
  assert.doesNotMatch(review, /100|listen|earlier|later/i)
})

test('format shifts and clock', () => {
  assert.equal(shiftLabel(120), '+120 ms')
  assert.equal(shiftLabel(-60), '−60 ms')
  assert.equal(clock(4996), '05.00')
})
