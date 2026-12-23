import { Check, CircleHelp, Minus, Plus, RotateCcw, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { activeShift, cutWarning, shiftLabel, timingHint, type Take } from '../domain/take'

export function verdictLabel(match: Take['match']) {
  return match.verdict === 'unmeasured' ? 'Unmeasured' : match.verdict === 'review' ? 'Review by ear' : 'Timing match'
}

export function Review({ take, duration, edit }: { take: Take; duration: number; edit: (patch: Partial<Take>) => void }) {
  const { match, adjusted, pcm } = take
  const offset = activeShift(take)
  const trim = useMemo(() => cutWarning(pcm, offset, duration), [pcm, offset, duration])
  const move = (ms: number) => edit({ edit: Math.min(800, Math.max(-800, ms)), adjusted: true })
  return <section className="review" aria-label="Timing adjustment">
    <div className="verdict-line">
      <h2 className={match.verdict === 'match' ? 'good' : 'warning'}>
        {match.verdict === 'match' ? <Check /> : <CircleHelp />}{verdictLabel(match)}
      </h2>
      <span className="mono" title="Fraction of the shot with measurements in both performances at the candidate shift">
        {Math.round(match.coverage * 100)}% overlap</span>
    </div>
    <p>{timingHint(match)}</p>
    {take.source === 'camera' && <p className="latency">Camera and mic delays vary. Check by ear.</p>}
    <div className="ab-switch" aria-label="Preview timing">
      <button aria-pressed={!adjusted} onClick={() => edit({ adjusted: false })}>Raw</button>
      <button aria-pressed={adjusted} onClick={() => edit({ adjusted: true })}>Adjusted <span>{shiftLabel(take.edit)}</span></button>
    </div>
    <div className="nudge">
      <button className="icon-btn" disabled={offset <= -800} aria-label="Move 10 milliseconds earlier"
        onClick={() => move(offset - 10)}><Minus /></button>
      <input type="range" className="offset" aria-label="Manual shift" aria-valuetext={shiftLabel(offset)} min={-800} max={800}
        value={offset} step={10} onChange={e => move(e.currentTarget.valueAsNumber)} />
      <button className="icon-btn" disabled={offset >= 800} aria-label="Move 10 milliseconds later"
        onClick={() => move(offset + 10)}><Plus /></button>
    </div>
    <div className="nudge-labels">
      <span>Earlier</span><button disabled={take.edit === match.shiftMs} onClick={() => edit({ edit: match.shiftMs, adjusted: true })}>
        <RotateCcw /> Reset {shiftLabel(match.shiftMs)}</button><span>Later</span>
    </div>
    {trim && <p className="trim-alert"><TriangleAlert /> Sound falls outside the shot. Check both ends.</p>}
  </section>
}
