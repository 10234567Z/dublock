import { useMemo } from 'react'
import { AudioLines, ScanLine } from 'lucide-react'
import type { LipSample, PcmTake } from '../domain/model'
import { activeShift, clock, shiftLabel, type Take } from '../domain/take'
import type { Live } from '../media/capture'
import type { Shot } from '../media/clip'

function trace(samples: LipSample[], duration: number, shift: number, ceiling: number) {
  let last = -Infinity
  return samples.map(p => {
    const x = (p.t + shift) / duration * 1000
    const y = 56 - Math.min(p.open / ceiling, 1) * 48
    const cmd = p.gapBefore || p.t - last > 120 ? 'M' : 'L'
    last = p.t
    return `${cmd}${x.toFixed(2)} ${y.toFixed(2)}`
  }).join('')
}

function waveform(pcm: PcmTake | undefined, duration: number) {
  if (!pcm) return ''
  const bin = duration * pcm.sampleRate / (1000 * 430)
  const peaks = []
  let highest = 0.001
  for (let i = 0; i < pcm.samples.length; i += bin) {
    let max = 0
    for (let j = Math.floor(i); j < i + bin && j < pcm.samples.length; j++) max = Math.max(max, Math.abs(pcm.samples[j]))
    highest = Math.max(max, highest)
    peaks.push(max)
  }
  return peaks.map((v, i) => {
    const half = Math.max(.5, (v / highest) ** .7 * 17)
    return `M${(i * 1000 / 430).toFixed(2)} ${(82 - half).toFixed(1)}v${(half * 2).toFixed(1)}`
  }).join('')
}

interface Props { shot: Shot; take?: Take; live?: Live; time: number; seek: (t: number) => void }

export function Timeline({ shot, take, live, time, seek }: Props) {
  const { duration, samples } = shot
  const offset = activeShift(take)
  const shiftX = offset / duration * 1000
  const ceiling = useMemo(() => Math.max(.08, ...samples.map(p => p.open)) * 1.1, [samples])
  const ref = useMemo(() => trace(samples, duration, 0, ceiling), [samples, duration, ceiling])
  const line = useMemo(() => trace(take?.samples ?? [], duration, offset, ceiling), [take, duration, offset, ceiling])
  const sound = useMemo(() => waveform(take?.pcm, duration), [take?.pcm, duration])
  const pct = (t: number) => `${Math.max(0, Math.min(1, t / duration)) * 100}%`
  const windows = take?.match.windows ?? []
  return <section className="timeline" aria-label="Take timeline">
    <div className="track-head">
      <h2>Timing</h2>
      <span className="shot-key">Picture</span>
      {(live || take) && <span className="take-key">{live ? 'Camera' : 'Take'}</span>}
      {take && <span className="move-value mono">{take.adjusted ? `Shift ${shiftLabel(offset)}` : 'Raw timing'}</span>}
    </div>
    <div className="track-body">
      <div className="track-labels mono">
        <span><ScanLine /> Lips</span><span><AudioLines /> Voice</span>
      </div>
      <div className="track-rows">
        <div className="rule mono" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => <span key={i}>{clock(duration * i / 8)}</span>)}
        </div>
        <div className="lanes">
          <svg viewBox="0 0 1000 102" preserveAspectRatio="none" aria-hidden="true">
            <path d={ref} className="ref-trace" vectorEffect="non-scaling-stroke" />
            <path d={live ? trace(live.samples, duration, 0, ceiling) : line} className="take-trace" vectorEffect="non-scaling-stroke" />
            <path d={sound} transform={`translate(${shiftX} 0)`} className="sound-wave" />
          </svg>
          {!sound && <span className="empty-lane">{live ? 'Camera tracking' : take ? 'Silent rehearsal' : 'Record or import a take to add sound'}</span>}
          <div className="playhead" style={{ left: pct(time) }} />
        </div>
        <input className="scrub" type="range" min={0} max={duration} step={1} value={Math.round(time)}
          aria-label="Seek shot" aria-valuetext={`${clock(time)} seconds`} disabled={!!live}
          onChange={e => seek(e.currentTarget.valueAsNumber)} />
      </div>
    </div>
    {take && <div className="window-grid">
      <span className="mono">By phrase</span>
      {windows.length ? windows.map((w, i) => {
        const timing = w.shiftMs === null ? 'Unmeasured' : shiftLabel(w.shiftMs)
        const title = `${clock(w.startMs)}–${clock(w.endMs)} s · ${timing} from raw`
        return <button className={w.shiftMs === null ? 'missed' : ''} key={i} onClick={() => seek(w.startMs)}
          aria-label={`Seek to ${title}`} title={title}
          aria-current={time >= w.startMs && (time < w.endMs || (time === duration && i === windows.length - 1)) ? 'true' : undefined}>
          <span>{w.shiftMs === null ? '—' : timing}</span>
        </button>
      }) : <small>Unmeasured</small>}
    </div>}
  </section>
}
