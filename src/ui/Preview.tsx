import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react'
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

type Mode = 'raw' | 'corrected'

export function Preview({ open, blocked }: { open: () => void; blocked: boolean }) {
  const [mode, setMode] = useState<Mode>('raw')
  const [both, setBoth] = useState(true)
  const [view, setView] = useState<'poster' | 'playing' | 'paused' | 'ended'>('poster')
  const [time, setTime] = useState(0)
  const [error, setError] = useState('')
  const ref = useRef<HTMLVideoElement>(null)
  // Invalidate pending play promises and any queued handoff when interrupted.
  const request = useRef(0)
  const playing = view === 'playing'
  function pause() {
    request.current++
    ref.current?.pause()
    setView(current => current === 'playing' ? 'paused' : current)
  }
  useEffect(() => {
    if (blocked) pause()
  }, [blocked])
  useEffect(() => {
    const video = ref.current!
    const hide = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', pause)
    return () => {
      request.current++
      video.pause()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', pause)
    }
  }, [])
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
  function fail() {
    pause()
    setView('poster')
    setBoth(true)
    setMode('raw')
    setTime(0)
    setError('Could not play the example. Check your connection or try Chrome or Edge.')
  }
  function play(type: Mode, compare: boolean, resume = false) {
    const el = ref.current!
    const id = ++request.current
    setError('')
    setMode(type)
    setBoth(compare)
    setView('playing')
    if (!resume) {
      el.src = `${base}examples/line/${type}.mp4`
      setTime(0)
    }
    void el.play().catch(() => {
      if (id === request.current) fail()
    })
  }
  function finish() {
    if (!ref.current?.ended || !playing || blocked || document.hidden) return
    if (both && mode === 'raw') return play('corrected', true)
    setView('ended')
    setTime(preview.duration)
  }
  function toggle() {
    if (playing) pause()
    else if (view === 'paused') play(mode, both, true)
    else play(both ? 'raw' : mode, both)
  }
  const verb = playing ? 'Pause' : view === 'ended' ? 'Replay' : view === 'paused' ? 'Resume' : 'Play'
  const action = `${verb} ${both ? 'comparison' : mode === 'raw' ? 'raw take' : 'adjusted take'}`
  const label = mode === 'raw' ? 'Raw take · Voice late' : `Adjusted ${shiftLabel(preview.shift)}`
  const step = both ? (mode === 'raw' ? '1/2' : '2/2') : ''
  return <section className="deck-wrap" aria-label="Hear two exports of the same take">
    <div className="deck">
      <div className="deck-top mono">
        <span><i /> Raw <ArrowRight aria-hidden="true" /> Adjusted</span>
        <button className="compare" type="button" onClick={() => both ? toggle() : play('raw', true)}>
          {both && playing ? <Pause fill="currentColor" /> : both && view === 'ended' ? <RotateCcw /> : <Play fill="currentColor" />}
          {both ? verb : 'Play'} both
        </button>
      </div>
      <span className="sr-only" role="status">{view !== 'poster' &&
        `${view === 'ended' ? 'Finished' : view === 'paused' ? 'Paused' : 'Playing'} ${step} ${label}. Open the damper.`}</span>
      <button type="button" className="monitor" onClick={toggle} aria-label={`${action} in monitor`}>
        {view === 'poster' && <Print />}
        <video ref={ref} playsInline preload="none" className={view === 'poster' ? 'out' : ''}
          onPause={e => { if (playing && e.currentTarget.paused && !e.currentTarget.ended) pause() }}
          onError={e => { if (e.currentTarget.error) fail() }}
          onEnded={finish} aria-label="Open the damper." />
        <span className="focus-marks" />
        {view !== 'poster' && <span className="monitor-label mono">{step && <b>{step} </b>}{label}</span>}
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
        <button type="button" aria-pressed={mode === 'raw'} onClick={() => play('raw', false)}>Raw take</button>
        <button type="button" aria-pressed={mode === 'corrected'} onClick={() => play('corrected', false)}>Adjusted <span>{shiftLabel(preview.shift)}</span></button>
      </div>
    </div>
    <div className="deck-details">
      <ExampleCredit />
      <button className="text-link" type="button" onClick={open}>Inspect this edit <ArrowUpRight /></button>
    </div>
    {error && <Notice message={error} clear={() => setError('')} />}
  </section>
}
