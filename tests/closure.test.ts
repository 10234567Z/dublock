import assert from 'node:assert/strict'
import test from 'node:test'
import { closureCues, closureTime, opening } from '../src/domain/closure.ts'
import { sampleAt } from '../src/domain/geometry.ts'
import { frameIndex, seekSeconds } from '../src/domain/frames.ts'
import type { LipSample } from '../src/domain/model.ts'

function sequence(...values: number[]): LipSample[] {
  return values.map((open, i) => ({ t: i * 1000 / 28, open, width: 0.52, contour: [] }))
}

test('spoken aperture descriptions agree with the visual thresholds and preserve missing data', () => {
  assert.deepEqual(sequence(0, .025, .026, .064, .065, .2).map(opening),
    ['narrow', 'narrow', 'parted', 'parted', 'open', 'open'])
  assert.equal(opening(null), 'unmeasured')
})

test('closure inspection seeks inside the picture frame with the largest raw difference', () => {
  const picture = sequence(.08, .01, .02, .1, .11, .01, .012, .09)
  const take = sequence(.1, .08, .08, .05, .08, .1, .17, .1)
  const t = closureTime(picture, take)!
  assert.ok(t > picture[6].t && t < picture[7].t)
  assert.equal(sampleAt(picture, t), picture[6])
  assert.equal(sampleAt(take, t), take[6])
  assert.equal(closureTime(picture, picture), undefined)
})

test('inspection and rehearsal stay on the measured frame when tracking skips decoded images', () => {
  const regular = Array.from({ length: 16 }, (_, i) => i * 1000 / 120)
  const variable = [0, 31.72, 32, 66.32, 66.5, 95]
  for (const [frames, indexes] of [[regular, [0, 4, 8, 12]], [variable, [0, 1, 3, 5]]]) {
    const picture = sequence(.1, .01, .02, .12).map((p, i) => ({ ...p, t: frames[indexes[i]] }))
    const take = picture.map((p, i) => ({ ...p, open: i === 2 ? .18 : .1 }))
    const [cue] = closureCues(picture, frames)
    const inspect = closureTime(picture, take, 120, frames)!
    assert.equal(frameIndex(frames, seekSeconds(0, cue) * 1000), indexes[1])
    assert.equal(frameIndex(frames, seekSeconds(0, inspect) * 1000), indexes[2])
    assert.equal(closureTime(picture, take, cue - 1, frames), undefined)
  }
})

test('rehearsal has one cue per measured narrowing, independent of the take and edit', () => {
  const picture = sequence(.11, .01, .01, .024, .1, .01, .012, .09)
  const marks = closureCues(picture)
  assert.deepEqual(marks.map(t => sampleAt(picture, t)), [picture[2], picture[5]])
  assert.deepEqual(marks, [81, 189])
  assert.equal(closureTime(picture, picture), undefined)
  // Two raw differences within the same closing movement share a target.
  assert.equal(closureCues(sequence(.1, .01, .02, .03, .01, .01, .1)).length, 1)
  // Cutting off a closing movement or losing a measurement must remove it.
  assert.deepEqual(closureCues(picture.slice(0, 7)), [81])
  picture[4].gapAfter = true
  picture[5].gapBefore = true
  assert.deepEqual(closureCues(picture), [81])
  picture[0].gapAfter = true
  assert.deepEqual(closureCues(picture), [])
})

test('rehearsal omits isolated dips, long closed holds and interrupted observations', () => {
  assert.deepEqual(closureCues([]), [])
  assert.deepEqual(closureCues(sequence(.08, .01, .08)), [])
  assert.deepEqual(closureCues(sequence(.08, ...Array(19).fill(.01), .08)), [])
  const broken = sequence(.08, .01, .01, .08)
  broken[3].t += 140
  assert.deepEqual(closureCues(broken), [])
})

test('skip a single bad frame, silence, small differences, missing samples and gaps on either side', () => {
  const raw = sequence(.1, .1, .1, .1, .1)
  for (const picture of [
    sequence(.1, .01, .08, .1), sequence(.01, .01, .01, .1),
    sequence(.1, .01, .01, .01), sequence(.08, .06, .06, .08),
  ]) assert.equal(closureTime(picture, raw), undefined)
  const picture = sequence(.1, .01, .01, .08)
  assert.equal(closureTime(picture, sequence(.04, .04, .04, .04)), undefined)
  assert.equal(closureTime(picture, []), undefined)
  for (const i of [0, 1, 2]) {
    const broken = structuredClone(picture)
    broken[i].gapAfter = true
    broken[i + 1].gapBefore = true
    assert.equal(closureTime(broken, raw), undefined)
  }
  const late = picture.map(p => ({ ...p, t: p.t + 1000 }))
  assert.equal(closureTime(late, raw), undefined)
  late[0].t = 0
  assert.equal(closureTime(late, late.map(p => ({ ...p, open: .1 }))), undefined)
})
