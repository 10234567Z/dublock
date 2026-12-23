import { useMemo } from 'react'
import { opening } from '../domain/closure'
import { outerLength, sampleAt } from '../domain/geometry'
import type { LipSample } from '../domain/model'
import { activeShift, cue, type Take } from '../domain/take'
import type { Live } from '../media/capture'
import { ring } from '../ui/paths'

function Lip({ sample, dashed }: { sample: LipSample; dashed?: boolean }) {
  const color = dashed ? '#ff754e' : '#f3f1e6'
  const outer = ring(sample.contour.slice(0, outerLength), 240)
  const inner = ring(sample.contour.slice(outerLength), 240)
  return <path d={`${outer}${inner}`} stroke={color} fill={color} fillRule="evenodd"
    fillOpacity=".06" strokeWidth="2.4" strokeDasharray={dashed ? '11 4.5' : undefined} />
}

function Feedback({ live, reference }: { live: Live; reference: LipSample[] }) {
  const interval = Math.floor(live.at / 240) * 240
  const lag = useMemo(() => cue(reference, live.samples, interval), [reference, live.samples, interval])
  if (live.phase === 'finish') return <>Checking the take…</>
  if (live.phase === 'permission') return <>Allow access in your browser</>
  if (live.phase === 'setup') return <>Starting lip tracking…</>
  if (live.hint) return <span className="warning">{live.hint}</span>
  if (live.phase === 'perform' && !live.current && !live.samples.length && live.time < 400) return <>Follow the white outline</>
  if (!live.current) return <span className="warning">Face the camera · unmeasured</span>
  if (live.phase === 'frame' || live.phase === 'count') return <>Hold this position</>
  if (live.delayed) return <span className="warning">Feedback delayed · follow the picture</span>
  if (lag === null || !sampleAt(reference, live.at)) return <>Follow the white outline</>
  if (Math.abs(lag) <= 60) return <span className="good">In time</span>
  return <span className="warning">{Math.abs(lag)} ms {lag > 0 ? 'ahead · ease back' : 'behind · pick up'}</span>
}

export function Scope({ samples, time, pictureTime, live, take, paused }: {
  samples: LipSample[]; time: number; pictureTime: number; live?: Live; take?: Take; paused: boolean
}) {
  // Compare the lips to the picture sample from the same instant even when
  // inference trails playback. The on-picture target itself stays current.
  const ref = sampleAt(samples, live?.at ?? pictureTime)
  const other = live ? live.current : take && sampleAt(take.samples, time - activeShift(take))
  const name = live ? 'Camera' : 'Take'
  const description = `Picture lips ${opening(ref)}.${live || take ? ` ${name} lips ${opening(other)}.` : ''}`
  return <section className="scope" aria-label="Lip comparison">
    <div className="scope-key mono">
      <span className="shot-key" aria-hidden="true">Picture{paused && ref && <small>{opening(ref)}</small>}</span>
      {(live || take) && <span className="take-key" aria-hidden="true">{name}{paused && other && <small>{opening(other)}</small>}</span>}
      {live && <span className="rate" title="Usable camera observations received in the last second">{live.hz} / s</span>}
    </div>
    <span className="sr-only" aria-live="polite" aria-atomic="true">{paused && description}</span>
    <div className="scope-view">
      <svg viewBox="-160 -79 320 158" role="img" aria-label={description}>
        <path d="M-148 0h296M0 -65V65" stroke="#535a53" strokeDasharray="2 5" fill="none" />
        <path d="M-143 0h13m260 0h13M0 -67v10m0 114v10" stroke="#7d857c" />
        {ref && <Lip sample={ref} />}
        {other && <Lip sample={other} dashed />}
      </svg>
    </div>
    {live ? <div className="live-hint"><Feedback live={live} reference={samples} /></div>
      : (!ref || (take && !other)) && <span className="gap-label mono">{!ref ? 'Picture' : 'Take'} unmeasured</span>}
  </section>
}
