import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react'
import { outerLength } from '../domain/geometry'
import { clock, shiftLabel } from '../domain/take'
import { ring } from './paths'
import { base, Notice } from './shared'
import { ExampleCredit } from './Info'
import preview from './preview.json'

// Decorative print made from one measured frame of the public example.
const outside = ring(preview.lip.slice(0, outerLength), 610)
const inside = ring(preview.lip.slice(outerLength), 610)

function Print() {
  return <svg className="lip-print" viewBox="0 0 530 300" aria-hidden="true">
    <g transform="translate(262 144) rotate(-10)" fill="none" strokeLinejoin="round">
      {Array.from({ length: 14 }, (_, i) =>
        <path key={i} d={`${outside}${inside}`} stroke={i === 13 ? '#ffdec4' : '#ff623c'}
          strokeWidth={i === 13 ? 2.5 : 1.4} opacity={0.28 + i * 0.055}
          transform={`translate(${(i - 8) * 6} ${(8 - i) * 2}) scale(1 ${(1 - (13 - i) / 32)})`} />)}
    </g>
  </svg>
}

export function Preview({ open }: { open: () => void }) {
  const [mode, setMode] = useState<'raw' | 'corrected'>('corrected')
  const [view, setView] = useState<'poster' | 'playing' | 'paused' | 'ended'>('poster')
  const [time, setTime] = useState(0)
  const [error, setError] = useState('')
  const ref = useRef<HTMLVideoElement>(null)
  const playing = view === 'playing'
  useEffect(() => {
    if (!playing) return
    let id: number
    const step = () => {
      setTime((ref.current?.currentTime ?? 0) * 1000)
      id = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(id)
  }, [playing])
  function play(type = mode) {
    const el = ref.current!
    setError('')
    setMode(type)
    if (type !== mode || !el.src) {
      el.src = `${base}examples/line/${type}.mp4`
      setTime(0)
    }
    if (el.ended) el.currentTime = 0
    void el.play().catch(e => {
      if (e.name !== 'AbortError') setError('Could not play this MP4. Try the example in Chrome or Edge.')
    })
  }
  function toggle() {
    if (playing) ref.current?.pause()
    else play()
  }
  const action = playing ? 'Pause example' : view === 'ended' ? 'Replay example' : 'Play example'
  return <section className="deck-wrap" aria-label="Hear two exports of the same take">
    <div className="deck">
      <div className="deck-top mono">
        <span><i /> Sync test</span>
        <span>01 &nbsp; / &nbsp; {clock(preview.duration)} s</span>
      </div>
      <button type="button" className="monitor" onClick={toggle} aria-label={`${action} in monitor`}>
        <Print />
        <video ref={ref} playsInline preload="none" className={view === 'poster' ? 'out' : ''}
          onPlaying={() => setView('playing')} onPause={() => setView('paused')}
          onEnded={() => { setView('ended'); setTime(preview.duration) }} aria-label="Open the damper." />
        <span className="focus-marks" />
        {view !== 'poster' && <span className="monitor-label mono">{mode === 'raw' ? 'Raw take' : `Adjusted ${shiftLabel(preview.shift)}`}</span>}
        {view !== 'poster' && <span className="example-sub">Open the damper.</span>}
      </button>
      <div className="deck-track">
        <button type="button" className="deck-play" aria-label={action} onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : view === 'ended' ? <RotateCcw /> : <Play fill="currentColor" />}
        </button>
        <div className="deck-wave" aria-hidden="true">
          {preview[mode].map((v, i, a) => <i key={i} style={{ height: `${v * 2}%` }}
            className={i / a.length < time / preview.duration ? 'heard' : ''} />)}
        </div>
        <span className="mono">{clock(time)}</span>
      </div>
      <div className="ab-switch">
        <button type="button" aria-pressed={mode === 'raw'} onClick={() => play('raw')}>Raw take</button>
        <button type="button" aria-pressed={mode === 'corrected'} onClick={() => play('corrected')}>Adjusted <span>{shiftLabel(preview.shift)}</span></button>
      </div>
    </div>
    <div className="deck-details">
      <ExampleCredit />
      <button className="text-link" type="button" onClick={() => { ref.current?.pause(); open() }}>Inspect this edit <ArrowUpRight /></button>
    </div>
    {error && <Notice message={error} clear={() => setError('')} />}
  </section>
}
