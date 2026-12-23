import { readFileSync } from 'node:fs'
import { align } from '../src/domain/alignment.ts'

type Clip = { samples: [number, number][], starts: [number, number] }
const pairs: [Clip, Clip][] = JSON.parse(readFileSync(0, 'utf8'))
const outside = pairs.filter(pair => pair.some(clip => clip.starts.some(t => t >= 1600)))
console.log(`${outside.length} pairs include a labeled start beyond the observed frames`)

function trace(clip: Clip) {
  return clip.samples.map(([open, width], i) => ({ t: i * 40, open, width, contour: [] }))
}

const results = pairs.map(([reference, take]) => {
  const { verdict, shiftMs } = align(trace(reference), trace(take), 1600)
  const error = (delay: number) => reference.starts.reduce((sum, start, i) =>
    sum + Math.abs(take.starts[i] + delay - start), 0) / 2
  return { verdict, direct: error(0), adjusted: error(shiftMs) }
})

function summarize(rows: typeof results) {
  const mean = (key: 'direct' | 'adjusted') => rows.length
    ? (rows.reduce((sum, r) => sum + r[key], 0) / rows.length).toFixed(2) : '—'
  return {
    pairs: rows.length,
    share: `${(100 * rows.length / results.length).toFixed(1)}%`,
    directMs: mean('direct'),
    adjustedMs: mean('adjusted'),
    improved: rows.filter(r => r.adjusted < r.direct).length,
    tied: rows.filter(r => r.adjusted === r.direct).length,
    worse: rows.filter(r => r.adjusted > r.direct).length,
    directOver80: rows.filter(r => r.direct > 80).length,
    adjustedOver80: rows.filter(r => r.adjusted > 80).length,
  }
}

console.table({
  all: summarize(results),
  match: summarize(results.filter(r => r.verdict === 'match')),
  review: summarize(results.filter(r => r.verdict === 'review')),
  unmeasured: summarize(results.filter(r => r.verdict === 'unmeasured')),
  matchOnlyPolicy: summarize(results.map(r =>
    r.verdict === 'match' ? r : { ...r, adjusted: r.direct })),
})
