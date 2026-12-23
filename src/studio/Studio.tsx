import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen, Camera, ChevronLeft, ChevronRight, Download, FileVideo2, LockKeyhole, Mic, MicOff,
  Pause, Play, ScanFace, ScanLine, SkipBack, Square, StepBack, StepForward, Trash2, X, ZoomIn, ZoomOut,
} from 'lucide-react'
import type { Session } from '../Home'
import { closureCues, closureTime } from '../domain/closure'
import { frameIndex, stepFrame } from '../domain/frames'
import { activeShift, clock, makeTake, shiftLabel, type Take } from '../domain/take'
import { capture, initialLive, type Live } from '../media/capture'
import { readClip } from '../media/clip'
import { muxTake, shiftPcm, wavBlob } from '../media/export'
import { usePlayback } from '../media/usePlayback'
import { ExampleCredit, Guide, Privacy } from '../ui/Info'
import { Brand, download, Notice, Progress } from '../ui/shared'
import { useJob } from '../ui/useJob'
import { Clear, Export, Inspector, Permission, type Method } from './Prompts'
import { ClosureCues, ClosureRail } from './ClosureCues'
import { Focus } from './Focus'
import { Review, verdictLabel } from './Review'
import { Scope } from './Scope'
import { Seek } from './Seek'
import { Timeline } from './Timeline'
import './studio.css'

type Page = Method | 'guide' | 'privacy' | 'leave' | 'delete' | 'export' | 'inspector'
type CaptureState = { live: Live; voice: boolean }

function announcement({ live, voice }: CaptureState) {
  switch (live.phase) {
    case 'permission': return 'Waiting for device permission.'
    case 'setup': return 'Starting the camera.'
    case 'frame': return live.hint || 'Face the camera.'
    case 'count': return live.count > 0 ? `${live.count}` : 'Get ready.'
    case 'perform':
      if (live.hint) return live.hint
      if (!live.current && (live.time >= 400 || live.samples.length)) return 'Tracking lost.'
      return voice ? 'Recording.' : 'Rehearsing.'
    case 'finish': return 'Take finished.'
  }
}

type Props = { session: Session; leave: () => void; setTakes: (takes: Take[]) => void }

export function Studio({ session: { shot, takes, example }, leave, setTakes }: Props) {
  const [page, setPage] = useState<Page>()
  const [record, setRecord] = useState<CaptureState>()
  const [selected, setSelected] = useState<number | undefined>(takes[0]?.id)
  const [cue, setCue] = useState('')
  const [zoom, setZoom] = useState(false)
  const [saved, setSaved] = useState('')
  const studio = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const line = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLVideoElement>(null)
  const stop = useRef<HTMLButtonElement>(null)
  const counter = useRef(takes[0]?.id ?? 0)
  const { run, progress, cancel, error, setError } = useJob()
  const take = takes.find(t => t.id === selected)
  const cues = useMemo(() => closureCues(shot.samples, shot.frameTimes), [shot])
  const play = usePlayback(shot, take, setError)
  const time = record?.live.time ?? play.time
  const frame = frameIndex(shot.frameTimes, time)
  const pictureTime = shot.frameTimes[frame] ?? time
  const locked = !!(record || progress || page)
  const sensor = shot.sensor === 'presage' ? 'SmartSpectra' : 'MediaPipe'
  const close = () => setPage(undefined)
  const capturing = !!record
  useLayoutEffect(() => {
    if (!capturing) return
    // A performer may have scrolled past the picture to request the camera.
    // Bring back the preview and count once, before showing live feedback.
    stop.current?.focus({ preventScroll: true })
    const bar = stop.current?.parentElement
    if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: 'start' })
  }, [capturing])
  useEffect(() => {
    // On entry or when the invoking control disappeared (e.g. the last take).
    if (!locked && document.activeElement === document.body) studio.current?.focus({ preventScroll: true })
  }, [locked])
  function endSession() {
    leave()
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLButtonElement>('.hero-actions .primary')?.focus()
    })
  }
  function show(next: Page) {
    play.pause()
    setError('')
    setSaved('')
    setPage(next)
  }
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (locked || e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || !(e.target instanceof Element)) return
      if (e.target !== document.body && !studio.current?.contains(e.target)) return
      if (e.target.closest('dialog,textarea,select,[contenteditable],input:not([type=range]),a,summary')) return
      if (e.ctrlKey) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          if (!e.repeat) play.toggle()
        }
        return
      }
      if (e.target.closest('button,input')) return
      if (e.code === 'Space' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        if (e.code === 'Space') play.toggle()
        else play.seek(stepFrame(shot.frameTimes, time, e.key === 'ArrowLeft' ? -1 : 1, shot.duration))
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [locked, time, play, shot])
  useEffect(() => {
    if (!saved) return
    const id = setTimeout(() => setSaved(''), 4600)
    return () => clearTimeout(id)
  }, [saved])

  function install(next: Take) {
    play.seek(0)
    setTakes([...takes, next])
    setSelected(next.id)
  }
  function edit(patch: Partial<Take>) {
    setTakes(takes.map(t => t.id === selected ? { ...t, ...patch } : t))
  }
  function remove() {
    play.seek(0)
    const remaining = takes.filter(t => t.id !== selected)
    setSelected(remaining.at(-1)?.id)
    setTakes(remaining)
    close()
  }
  function start(method: Method) {
    close()
    if (method === 'file') return picker.current?.click()
    const voice = method === 'camera'
    play.seek(0)
    setRecord({ voice, live: initialLive })
    void run(async job => {
      try {
        const { pcm, samples, log } = await capture({
          shot, picture: play.video.current!, camera: camera.current!, job, voice,
          update: live => setRecord({ live, voice }),
        })
        job.signal.throwIfAborted()
        install(makeTake(shot.samples, shot.duration, ++counter.current, method, samples, pcm, log))
      } finally {
        setRecord(undefined)
        play.seek(0)
      }
    })
  }
  function importTake(file: File) {
    void run(async (job, showProgress) => {
      const progress = (n: number) => showProgress('Measuring the new take', n)
      progress(0)
      const { shot: reading, pcm } = await readClip(file, { voice: true, sensor: shot.sensor, job, progress })
      install(makeTake(shot.samples, shot.duration, ++counter.current, 'file', reading.samples, pcm, reading.log))
    })
  }
  function save(format: 'mp4' | 'wav') {
    if (!take?.pcm) return
    close()
    const pcm = take.pcm
    void run(async (job, showProgress) => {
      const audio = shiftPcm(pcm, activeShift(take), shot.duration)
      const data = format === 'wav' ? wavBlob(audio) : await muxTake(shot.file, audio, f => showProgress('Saving picture & voice', f), job.signal)
      job.signal.throwIfAborted()
      const timing = take.adjusted ? `${take.edit < 0 ? 'early' : 'delay'}-${Math.abs(take.edit)}ms` : 'raw'
      const name = `dublock-take-${String(take.id).padStart(2, '0')}-${timing}.${format}`
      download(data, name)
      setSaved(name)
    })
  }
  const live = record?.live
  const current = live ? undefined : take
  const closure = useMemo(() => current && current.match.verdict !== 'unmeasured'
    ? closureTime(shot.samples, current.samples, current.durationMs, shot.frameTimes) : undefined, [current, shot])
  const atLimit = takes.length >= 8
  const inspect = (t: number) => { play.seek(t); setZoom(true) }
  const cueSet = <ClosureCues cues={cues} take={current} time={time} inspect={inspect}
    previous={current && takes.findLast(t => t.id < current.id && t.source === 'rehearsal')} />
  const practicing = live && !record.voice && cues.length > 0
  return <div className="studio" ref={studio} tabIndex={-1} role="region" aria-label="Dialogue replacement studio">
    <header className="studio-head">
      <button onClick={() => show('leave')} disabled={!!record} className="go-back" aria-label="End session">
        <ChevronLeft /><Brand />
      </button>
      <div className="filename"><span>{shot.file.name}</span><small className="mono">{shot.width} × {shot.height}</small></div>
      <div className="head-actions">
        <button className="icon-btn" onClick={() => show('privacy')} aria-label="Privacy" title="Privacy" disabled={!!record}><LockKeyhole /></button>
        <button className="icon-btn" onClick={() => show('guide')} aria-label="Guide" title="Guide" disabled={!!record}><BookOpen /></button>
        <button className="btn accent" disabled={!current?.pcm} onClick={() => show('export')}><Download /> Export</button>
      </div>
    </header>

    <main className="workspace">
      <span className="sr-only" aria-live="polite" aria-atomic="true">{record && announcement(record)}</span>
      <div className="workbar">
        {live ? <div><ScanFace /><b>{sensor}</b><span className="work-date">
          {shot.sensor === 'presage' ? 'FACE_LANDMARKS' : 'Camera session'}</span></div> :
          <button onClick={() => show('inspector')} aria-label="Tracking details" title="See tracking details">
            <ScanFace /><b>{sensor}</b><span className="work-date">{shot.samples.length} picture samples</span><ChevronRight />
          </button>}
        {live ? <button ref={stop} className="cancel-top" onClick={cancel} aria-keyshortcuts="Escape" title="Stop capture (Esc)"><Square /> Stop capture</button>
          : <button className="clear-btn" onClick={() => show('leave')}><X /> End session</button>}
      </div>
      <div className="studio-grid">
        <div className="picture panel">
          <div className="screen">
            <Focus shot={shot} time={time} pictureTime={pictureTime} live={live} take={current} zoom={zoom}>
              <video muted playsInline preload="auto" ref={play.video} disableRemotePlayback
                aria-label="Silent original picture" className="picture-video" />
            </Focus>
            {!live && <button className="screen-play" aria-label={play.playing ? 'Pause picture' : 'Play picture'} onClick={play.toggle} />}
            <span className="corner mono">{live ? (record.voice ? 'Record take' : 'Rehearsal')
              : current ? <>{current.pcm ? 'Take' : 'Rehearsal'} {current.id} · {current.adjusted ? shiftLabel(current.edit) : 'Raw'}</> : 'Silent picture'}
              {zoom && !live && <span className="frame-count"> · Frame {frame + 1}/{shot.frameTimes.length}</span>}</span>
            {closure !== undefined && !play.playing && <button type="button" className="closure"
              title={`Zoom to ${clock(closure)} s, where the picture lips narrow and the raw take is more open. Compare Raw and Adjusted.`}
              aria-label="Check closure" data-here={zoom && time === closure}
              onClick={() => inspect(closure)}>
              <ScanLine /> Check closure <span className="mono">{clock(closure)}</span>
            </button>}
            <video muted playsInline disableRemotePlayback disablePictureInPicture ref={camera}
              className={`camera-preview ${live ? 'is-active' : ''}`} aria-label="Mirrored camera" />
            {live?.phase === 'count' && live.count > 0 && <span className="count">{live.count}</span>}
            {cue && <span className="script-cue">{cue}</span>}
          </div>
          <div className="transport">
            {live ? <button className="stop-btn" onClick={cancel}><Square fill="currentColor" /> Cancel</button> :
              <>
                <button className="icon-btn" title="Back to start" aria-label="Back to start" onClick={() => play.seek(0)}><SkipBack /></button>
                <button className="round-play" aria-label={play.playing ? 'Pause' : 'Play'} onClick={play.toggle}
                  aria-keyshortcuts="Control+Enter" title="Play / pause (Ctrl+Enter)">
                  {play.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
                </button>
                <div className="steps">
                  <button className="icon-btn" aria-label="Previous frame" title="Previous frame"
                    onClick={() => play.seek(stepFrame(shot.frameTimes, time, -1, shot.duration))}><StepBack /></button>
                  <button className="icon-btn" aria-label="Next frame" title="Next frame"
                    onClick={() => play.seek(stepFrame(shot.frameTimes, time, 1, shot.duration))}><StepForward /></button>
                </div>
              </>}
            <span className="tc mono">{clock(time)} <span>/ {clock(shot.duration)}</span></span>
            <Seek shot={shot} time={time} seek={play.seek} disabled={!!live} />
            <button className="focus-btn" type="button" title="Toggle lip close-up and motion overlay"
              aria-pressed={zoom} aria-label="Focus lips" onClick={() => setZoom(v => !v)}>
              {zoom ? <ZoomOut /> : <ZoomIn />}<span>Focus lips</span>
            </button>
          </div>
        </div>
        {practicing ? <ClosureRail cues={cues} live={live} /> : <div className="cue-bar panel">
          <label htmlFor="line" className="mono">Line</label>
          <input id="line" ref={line} type="text" maxLength={115} autoComplete="off" spellCheck={false} disabled={!!live} value={cue}
            onChange={e => setCue(e.target.value)} placeholder="Type the dialogue to show it on screen (optional)" />
          {cue && !live && <button className="icon-btn" onClick={() => { setCue(''); line.current?.focus() }}
            aria-label="Clear cue"><X /></button>}
        </div>}
        <aside className="director panel" aria-label="Performance">
          <Scope samples={shot.samples} time={time} pictureTime={pictureTime} live={live} take={current} paused={!play.playing && !live} />
          {record && live ? <div className="on-air">
            <h2>{record.voice ? <Mic /> : <MicOff />}{record.voice ? 'Recording session' : 'Silent rehearsal'}</h2>
            {record.voice && <div className="level"><i style={{ width: `${Math.min(100, Math.sqrt(live.peak) * 125)}%` }} /></div>}
            <p>{live.phase === 'finish' ? 'Finishing the comparison…'
              : live.phase === 'perform' ? 'Match the orange line to the picture. Gaps stay unmeasured.'
                : practicing ? <><span className="aim">After the count, close your lips as each white dot crosses the orange line.</span>
                  <span className="still">After the count, match the lips in the picture. Check each closure afterward.</span></>
                : 'Keep your mouth in view. Begin with the picture after the countdown.'}</p>
            <button className="btn secondary full" onClick={cancel}>Cancel {record.voice ? 'take' : 'rehearsal'}</button>
          </div> : <>
            {take ? <Review take={take} duration={shot.duration} edit={edit}>{cueSet}</Review> :
              <div className="first-run">
                <h2>Follow the lips.</h2>
                <p>Rehearse with your camera, then record the line. Match your orange outline to the white one.</p>
                {cueSet}
              </div>}
            <div className="record-options">
              <button className="btn secondary" onClick={() => show('rehearsal')} disabled={atLimit}><Camera /> Rehearse</button>
              <button className="btn accent" onClick={() => show('camera')} disabled={atLimit}><Mic /> Record take</button>
              <button className="text-link" onClick={() => show('file')} disabled={atLimit}><FileVideo2 /> Import filmed take</button>
              <input hidden type="file" aria-label="Choose filmed take" ref={picker} accept="video/mp4,video/quicktime,video/webm,.mov"
                onChange={e => { if (e.target.files?.[0]) importTake(e.target.files[0]); e.target.value = '' }} />
              {atLimit && <p>Delete a take to make room.</p>}
            </div>
          </>}
        </aside>
      </div>
      <Timeline shot={shot} time={time} take={current} live={live} seek={play.seek} />
      {takes.length > 0 && !record && <section className="take-list">
        <h2>Takes <span>{takes.length}</span></h2>
        <div className="take-items">
          {takes.map(t => <button key={t.id} aria-pressed={t.id === selected} onClick={() => {
            play.seek(0); setSelected(t.id); setSaved('')
          }}>
            {t.pcm ? t.source === 'camera' ? <Mic /> : <FileVideo2 /> : <MicOff />}
            <span>{t.pcm ? 'Take' : 'Rehearsal'} {t.id}</span>
            <small>{verdictLabel(t)}</small>
          </button>)}
        </div>
        {take && <button className="icon-btn remove" aria-label={`Delete take ${take.id}`} onClick={() => show('delete')}><Trash2 /></button>}
      </section>}
      <footer className="studio-foot">
        <span>{example ? <ExampleCredit /> : 'One session · Local media'}</span>
        <span>Phrase shifts are measured from raw timing. A dash means unmeasured.</span>
      </footer>
    </main>
    {progress && <Progress {...progress} cancel={cancel} />}
    {error && <Notice message={error} clear={() => setError('')} />}
    {saved && <div role="status" className="saved"><Download /> Download started · {saved}</div>}
    {page === 'privacy' && <Privacy close={close} />}
    {page === 'inspector' && <Inspector shot={shot} take={take} close={close} />}
    {page === 'guide' && <Guide close={close} />}
    {page === 'export' && take && <Export take={take} duration={shot.duration} save={save} close={close} />}
    {page === 'delete' && take && <Clear single={take.id} clear={remove} close={close} />}
    {page === 'leave' && <Clear clear={endSession} close={close} />}
    {(page === 'rehearsal' || page === 'camera' || page === 'file') &&
      <Permission method={page} sensor={shot.sensor} close={close} begin={() => start(page)} />}
  </div>
}
