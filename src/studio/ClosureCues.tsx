import { ArrowRight, ScanLine } from 'lucide-react'
import { opening } from '../domain/closure'
import { displayToleranceMs, sampleAt } from '../domain/geometry'
import { clock, takeSample, type Take } from '../domain/take'
import type { Live } from '../media/capture'
import './closures.css'

type Props = {
  cues: number[]
  time: number
  inspect: (t: number) => void
  take?: Take
  previous?: Take
}

/** Every attempt is compared at the same original-picture instants. A manual
 * shift changes the preview, never the evidence from an earlier rehearsal. */
export function ClosureCues({ cues, time, inspect, take, previous }: Props) {
  if (!cues.length) return null
  const prior = take?.source === 'rehearsal' && !take.adjusted ? previous : undefined
  const name = take ? `${take.adjusted ? 'Adjusted' : 'Raw'} ${take.pcm ? 'take' : 'rehearsal'} ${take.id}` : 'Inspect'
  const label = prior && take ? `Rehearsal ${prior.id} → ${take.id}` : name
  return <div className="cue-set" role="group" aria-label="Picture closures">
    <div className="cue-heading"><b>Picture closures</b><span>{label}</span></div>
    <div className="cue-list">
      {cues.map(t => {
        const now = take && opening(takeSample(take, t))
        const before = prior && opening(sampleAt(prior.samples, t))
        const seconds = (t / 1000).toFixed(3)
        const description = `Inspect picture closure at ${seconds} seconds` +
          (prior ? `. Rehearsal ${prior.id}: ${before}` : '') +
          (now ? `. ${name}: ${now}` : '')
        return <button key={t} title={description} aria-label={description} aria-current={time === t || undefined}
          onClick={() => inspect(t)}>
          <span className="cue-time"><ScanLine />{clock(t)} s</span>
          {now && <span className="cue-reading">
            {before && <><span>{before}</span><ArrowRight /></>}
            <b data-opening={now}>{now}</b>
          </span>}
        </button>
      })}
    </div>
  </div>
}

/** A mark reaches the fixed line at its picture timestamp. The readout waits
 * for the camera clock to pass the nearest-sample window. Always re-read the
 * series so delayed or retracted observations can still correct the result. */
export function ClosureRail({ cues, live }: { cues: number[]; live: Live }) {
  const index = cues.findLastIndex(t => live.time >= t && live.observedThrough >= t + displayToleranceMs)
  const result = index < 0 ? undefined : opening(sampleAt(live.samples, cues[index]))
  return <div className="cue-bar panel cue-rail" role="group" aria-label="Rehearsal closures">
    <b className="aim">Close on the line</b>
    <b className="still">Picture closures</b>
    <div className="markers" aria-hidden="true">
      {cues.map((t, i) => {
        const dt = t - live.time
        if (dt < -520 || dt > 1520) return null
        return <i key={t} style={{ left: `${25 + dt / 20}%` }}
          data-opening={i <= index ? opening(sampleAt(live.samples, t)) : undefined} />
      })}
    </div>
    <span className="cue-result">Cue {index + 1}/{cues.length}
      <b data-opening={result}>{result ?? 'waiting'}</b>
    </span>
  </div>
}
