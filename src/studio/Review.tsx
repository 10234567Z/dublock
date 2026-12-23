import { useRef, type ReactNode } from 'react'
import { Check, CircleHelp, Minus, Plus, RotateCcw, Scissors, Timer } from 'lucide-react'
import { activeShift, rehearsalHint, shiftLabel, timingChoice, timingHint, trimNotice, type Take } from '../domain/take'

export function verdictLabel({ match, pcm }: Take) {
  if (match.verdict === 'unmeasured') return 'Unmeasured'
  if (match.verdict === 'review') return pcm ? 'Review by ear' : 'Review motion'
  if (pcm) return 'Timing match'
  return Math.abs(match.shiftMs) <= 60 ? 'In time' : match.shiftMs > 0 ? 'Early' : 'Late'
}

export function Review({ take, duration, edit, children }: {
  take: Take; duration: number; edit: (patch: Partial<Take>) => void; children: ReactNode
}) {
  const { match, adjusted, pcm } = take
  const offset = activeShift(take)
  const slider = useRef<HTMLInputElement>(null)
  const trim = trimNotice(pcm, offset, duration)
  const offTime = !pcm && Math.abs(match.shiftMs) > 60
  function move(ms: number) {
    const next = Math.min(800, Math.max(-800, ms))
    if (Math.abs(next) === 800) slider.current?.focus()
    edit({ edit: next, adjusted: true })
  }
  return <section className="review" aria-label="Timing adjustment">
    <div className="verdict-line">
      <h2 className={match.verdict === 'match' && !offTime ? 'good' : 'warning'}>
        {match.verdict !== 'match' ? <CircleHelp /> : offTime ? <Timer /> : <Check />}{verdictLabel(take)}
      </h2>
      <span className="mono" title="Share of the shot with both faces tracked in the timing analysis. This does not measure sync accuracy.">
        {Math.round(match.coverage * 100)}% tracking overlap</span>
    </div>
    <p>{pcm ? timingHint(match) : rehearsalHint(match)}</p>
    <p className="latency">{pcm ? 'High overlap doesn’t guarantee accurate sync.' : 'Silent rehearsal · Timing estimates use the raw movement.'}</p>
    {take.source === 'camera' && <p className="latency">Camera and mic delays vary. Check by ear.</p>}
    <div className="ab-switch" aria-label="Preview timing">
      <button aria-pressed={!adjusted} onClick={() => edit({ adjusted: false })}>Raw</button>
      <button aria-pressed={adjusted} onClick={() => edit({ adjusted: true })}>Adjusted <span>{shiftLabel(take.edit)}</span></button>
    </div>
    <div className="nudge">
      <button className="icon-btn" disabled={offset <= -800} aria-label="Move 10 milliseconds earlier"
        onClick={() => move(offset - 10)}><Minus /></button>
      <input ref={slider} type="range" className="offset" aria-label="Manual shift" aria-valuetext={shiftLabel(offset)} min={-800} max={800}
        value={offset} step={10} onChange={e => move(e.currentTarget.valueAsNumber)} />
      <button className="icon-btn" disabled={offset >= 800} aria-label="Move 10 milliseconds later"
        onClick={() => move(offset + 10)}><Plus /></button>
    </div>
    <div className="nudge-labels">
      <span>Earlier</span><button disabled={take.edit === match.shiftMs} onClick={() => { slider.current?.focus(); move(match.shiftMs) }}>
        <RotateCcw /> Reset {shiftLabel(match.shiftMs)}</button><span>Later</span>
    </div>
    <p className="active-timing">Active: {timingChoice(take)}</p>
    {trim && <p className="trim-note"><Scissors /> {trim}</p>}
    {children}
  </section>
}
