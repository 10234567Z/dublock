import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ArrowRight, BookOpen, CirclePlay, Github, LockKeyhole, ScanFace, Upload, Video, X } from 'lucide-react'
import { readClip, type Shot } from './media/clip'
import { configured } from './tracking/tracker'
import type { Sensor } from './domain/model'
import { makeTake, type Take } from './domain/take'
import { ExampleCredit, Guide, LocalSetup, Privacy, TrackerNote } from './ui/Info'
import { Preview } from './ui/Preview'
import { FilmShot, RecordedShot } from './ui/FilmShot'
import { base, Brand, Dialog, Notice, Progress, repo } from './ui/shared'
import { useJob } from './ui/useJob'
import './ui/home.css'

type Example = 'line' | 'pace'
type Source = File | Example | { recording: File }
export type Session = { shot: Shot; takes: Take[]; example?: Example }

function linkedExample(): Example | undefined {
  const id = new URL(location.href).searchParams.get('example')
  return id === 'line' || id === 'pace' ? id : undefined
}

async function exampleFile(id: Example, type: 'shot' | 'take', signal: AbortSignal) {
  const result = await fetch(`${base}examples/${id}/${type}.mp4`, { signal })
  if (!result.ok) throw new Error('Could not load the example. Check your connection and retry.')
  return new File([await result.blob()], `${id}-${type}.mp4`, { type: 'video/mp4' })
}

export function Home({ start }: { start: (session: Session) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState<'guide' | 'privacy' | 'film'>()
  // A deep link only opens the consent dialog. It never starts analysis.
  const [source, setSource] = useState<Source | undefined>(linkedExample)
  const [allowed, setAllowed] = useState(false)
  const [native, setNative] = useState(false)
  const [sensor, setSensor] = useState<Sensor>('mediapipe')
  const selecting = useRef(!!source)
  const [dropping, setDropping] = useState(false)
  const { run, error, setError, progress, cancel } = useJob()
  const filmed = typeof source === 'object' && 'recording' in source
  useEffect(() => {
    const url = new URL(location.href)
    if (url.searchParams.has('example')) {
      url.searchParams.delete('example')
      history.replaceState(null, '', url)
    }
    let active = true
    void configured().then(ready => {
      if (active && ready) {
        setNative(true)
        if (!selecting.current) setSensor('presage')
      }
    })
    return () => { active = false }
  }, [])
  const choose = (value?: Source) => {
    selecting.current = !!value
    setSource(value)
    setAllowed(false)
    setError('')
  }
  function selectSensor(next: Sensor) {
    if (sensor !== next) setAllowed(false)
    setSensor(next)
  }
  function drop(event: DragEvent) {
    event.preventDefault()
    setDropping(false)
    if (progress || source || page) return
    if (event.dataTransfer.files.length !== 1) return setError('Drop one video at a time.')
    choose(event.dataTransfer.files[0])
  }
  const closeInfo = () => setPage(undefined)
  function film() {
    choose()
    setPage('film')
  }
  function open() {
    if (!source || !allowed) return
    const selection = source
    // The in-memory original may be the only copy. Let the performer retry
    // after cancellation or an SDK error with fresh tracking consent.
    if (filmed) setAllowed(false)
    else choose()
    void run(async (job, show) => {
      const example = typeof selection === 'string' ? selection : undefined
      const phase = example ? 'Measuring the silent shot · 1/2' : 'Measuring the silent shot'
      show(phase, 0)
      const file = typeof selection === 'string' ? await exampleFile(selection, 'shot', job.signal)
        : 'recording' in selection ? selection.recording : selection
      const { shot } = await readClip(file, {
        sensor, voice: false, job, progress: f => show(phase, f / (example ? 2 : 1)),
      })
      let first: Take | undefined
      if (example) {
        const second = await exampleFile(example, 'take', job.signal)
        const { shot: reading, pcm } = await readClip(second, {
          voice: true, sensor, job, progress: f => show('Comparing the filmed take · 2/2', 0.5 + f / 2),
        })
        first = makeTake(shot.samples, shot.duration, 1, 'file', reading.samples, pcm, reading.log)
      }
      job.signal.throwIfAborted()
      start({ shot, takes: first ? [first] : [], example })
    })
  }
  return <div className="home" onDragOver={event => {
    event.preventDefault()
    if (event.dataTransfer.types.includes('Files') && !source && !page && !progress) setDropping(true)
  }} onDragLeave={event => { if (!event.relatedTarget) setDropping(false) }} onDrop={drop}>
    <header className="home-head">
      <Brand />
      <nav aria-label="About DubLock">
        <button className="text-link" onClick={() => setPage('guide')}><BookOpen /> Guide</button>
        <button className="text-link" onClick={() => setPage('privacy')}><LockKeyhole /> Privacy</button>
        <a className="watch-link" href={`${base}demo/`}><CirclePlay /> Watch demo</a>
      </nav>
    </header>
    <main className="hero">
      <section className="intro">
        <div className="eyebrow mono"><span />Dialogue replacement studio</div>
        <h1>Keep the shot.<br /><em>Redo the line.</em></h1>
        <p>Lost the sound? Re-record your dialogue to match the lips on screen. Keep the original picture and your own voice.</p>
        <div className="hero-actions">
          <input ref={picker} hidden type="file" aria-label="Choose a shot" accept="video/mp4,video/quicktime,video/webm,.mov"
            onChange={e => { choose(e.target.files?.[0]); e.target.value = '' }} />
          <button className="btn primary" onClick={() => picker.current?.click()}><Upload /> Open a shot</button>
          <button className="btn secondary" onClick={() => choose('line')}>Try an example <ArrowRight /></button>
        </div>
        <div className="format">Drop MP4, MOV or WebM here <span>·</span> 1.2–15 s</div>
        <button className="text-link film-link" onClick={film}><Video /> Film a silent shot</button>
        {native && <span className="native-ready"><ScanFace /> SmartSpectra key configured</span>}
      </section>
      <Preview blocked={!!(page || source || progress)} open={() => choose('line')} />
    </main>
    <footer className="home-foot">
      <div><LockKeyhole /> Your files stay on this device.</div>
      <div><button onClick={() => setPage('guide')}>How it works</button>
        <a href={repo} target="_blank" rel="noreferrer"><Github /> GitHub</a></div>
    </footer>
    {dropping && <div className="drop-here"><Upload /> Drop one shot to begin</div>}
    {page === 'guide' && <Guide close={closeInfo} />}
    {page === 'privacy' && <Privacy close={closeInfo} />}
    {page === 'film' && <FilmShot close={closeInfo} onShot={recording => { closeInfo(); choose({ recording }) }} />}
    {source && !progress && <Dialog className={filmed ? 'filmed' : ''} title={typeof source === 'string' ? 'Try two real performances'
      : filmed ? 'Review your silent shot' : 'Before measuring the shot'} close={() => choose()}>
      {typeof source === 'string' ? <>
        <p>Same speaker, same line, two different days. The first clip has no audio track.
          The second brings the voice. No camera or microphone needed.</p>
        <div className="options">
          <button aria-pressed={source === 'line'} onClick={() => choose('line')}>
            <b>One short line</b><small>02.07 s · Compare starts</small></button>
          <button aria-pressed={source === 'pace'} onClick={() => choose('pace')}>
            <b>A change of pace</b><small>03.89 s · Compare phrases</small></button>
        </div>
        <ExampleCredit />
      </> : filmed ? <RecordedShot file={source.recording} discard={() => choose()} retake={film} />
        : <div className="selection"><span>{source.name}</span>
        <button className="icon-btn" aria-label="Remove shot" onClick={() => choose()}><X /></button></div>}
      <div className="tracking-consent">
        <h3 className="sensor-heading">Lip tracking</h3>
        {native && <div className="options">
          <button aria-pressed={sensor === 'presage'} onClick={() => selectSensor('presage')}>SmartSpectra</button>
          <button aria-pressed={sensor === 'mediapipe'} onClick={() => selectSensor('mediapipe')}>MediaPipe</button>
        </div>}
        <TrackerNote sensor={sensor} />
        {!native && <LocalSetup />}
        <p>Clips, lip motion and audio stay in memory until you clear the session or close this tab. Downloads stay on disk.</p>
        {filmed && error && <p role="alert" className="shoot-error">{error}</p>}
        <label className="agree"><input type="checkbox" checked={allowed} onChange={e => setAllowed(e.target.checked)} />
          <span>{typeof source === 'string'
            ? 'I’m 18+ and agree to analyze these licensed examples with the data use described above.'
            : filmed ? 'I agree to lip tracking, editing and the data use described above.'
              : 'I’m 18+ and have the adult performer’s permission for this analysis, edit and data use.'}</span></label>
        <button disabled={!allowed} className="btn primary full" onClick={open}>Open in studio <ArrowRight /></button>
      </div>
    </Dialog>}
    {progress && <Progress {...progress} cancel={cancel} />}
    {error && !filmed && <Notice message={error} clear={() => setError('')} />}
  </div>
}
