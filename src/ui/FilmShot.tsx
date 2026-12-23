import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Circle, Download, MicOff, RotateCcw, Square, Video } from 'lucide-react'
import { clock } from '../domain/take'
import { filmShot, type Filming } from '../media/filmShot'
import { useLocalVideo } from '../media/useLocalVideo'
import { describe, Dialog, download } from './shared'
import './filmShot.css'

function instruction(state: Filming) {
  switch (state.step) {
    case 'permission': return 'Allow camera access in your browser.'
    case 'preview': return state.fps !== undefined && state.fps < 25
      ? 'Slow preview. Add light or close other camera apps. Aim for 30 fps.'
      : 'Face the light and keep your whole face in view.'
    case 'count': return `Get ready · ${state.count}`
    case 'starting': return 'Starting…'
    case 'record': return 'Recording. Say your line, then pause before you stop.'
    case 'finishing': return 'Finishing the shot…'
  }
}

export function FilmShot({ close, onShot }: { close: () => void; onShot: (file: File) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const session = useRef<AbortController | null>(null)
  const action = useRef<HTMLButtonElement>(null)
  const [allowed, setAllowed] = useState(false)
  const [state, setState] = useState<Filming>()
  const [error, setError] = useState('')
  useLayoutEffect(() => () => {
    session.current?.abort()
    session.current = null
  }, [])
  const canStop = state?.step === 'record' && state.elapsed >= 1200
  useEffect(() => {
    const active = document.activeElement
    if (active !== document.body && active !== action.current?.closest('dialog')) return
    if (state?.step === 'preview' || canStop) action.current?.focus()
  }, [state?.step, canStop])

  async function enable() {
    if (!allowed || session.current || !video.current) return
    const job = new AbortController()
    session.current = job
    setError('')
    setState({ step: 'permission' })
    try {
      const file = await filmShot(video.current, job, setState)
      if (session.current === job && !job.signal.aborted) onShot(file)
    } catch (cause) {
      if (session.current !== job) return
      setState(undefined)
      setError(describe(cause))
      setAllowed(false)
    } finally {
      if (session.current === job) session.current = null
    }
  }

  return <Dialog title="Film a silent shot" close={close} className="film-shot">
    <div className="shoot-screen" hidden={!state}>
      <video playsInline muted disableRemotePlayback disablePictureInPicture ref={video} aria-label="Mirrored camera preview" />
      <div className="mono">
        {state?.step === 'record' ? <span aria-hidden="true"><i /> Rec · {clock(state.elapsed)} / 15.00</span>
          : state?.step === 'preview' && state.fps !== undefined ? <span title="Frames displayed in the camera preview over the last second">
            Preview · {state.fps} fps</span> : 'Preview'}
      </div>
      {state?.step === 'count' && <b aria-hidden="true">{state.count}</b>}
    </div>
    {state ? <>
      <p className="direction" role="status">{instruction(state)}</p>
      <p className="shoot-tip"><MicOff /> Mic off · Try “Put the blue mug back, please.”</p>
      <div className="sheet-actions">
        <button className="btn secondary" onClick={close}>Cancel</button>
        {state.step === 'preview'
          ? <button className="btn primary" ref={action} onClick={() => state.start()}><Circle /> Start countdown</button>
          : <button className="btn primary" ref={action} disabled={!canStop}
            onClick={() => state.step === 'record' && state.finish()}><Square fill="currentColor" /> Stop filming</button>}
      </div>
    </> : <>
      <div className="devices"><Video /> Camera <span>·</span> <MicOff /> Mic off</div>
      <p>Say one line to the camera, then record the voice separately in the studio. Only you should be in the frame.</p>
      <p>Check the preview frame rate, then start a three-second countdown. Aim for 30 fps. Film for 1.2–15 seconds. Cancel or leave the tab to stop.</p>
      <p>The silent video stays in this tab’s memory until you discard it or clear the session. Lip tracking needs separate permission.</p>
      {error && <p role="alert" className="shoot-error">{error}</p>}
      <label className="agree">
        <input type="checkbox" checked={allowed} onChange={e => setAllowed(e.target.checked)} />
        <span>I’m 18+ and agree to record a silent video of myself.</span>
      </label>
      <button className="btn primary full" disabled={!allowed} onClick={enable}><Video /> Preview camera</button>
    </>}
  </Dialog>
}

export function RecordedShot({ file, retake, discard }: { file: File; retake: () => void; discard: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  useLocalVideo(video, file)
  return <div className="shot-copy">
    <video ref={video} muted controls playsInline disableRemotePlayback className="shot-review" aria-label="Recorded silent shot" />
    <div className="shot-actions">
      <button className="text-link" onClick={retake}><RotateCcw /> Retake</button>
      <button className="text-link" onClick={() => download(file, 'dublock-silent-shot.mp4')}><Download /> Save original</button>
      <button className="text-link" onClick={discard}>Discard shot</button>
    </div>
    <p>The camera is off. Closing this dialog discards the shot. Save a copy first if you want to keep it.</p>
  </div>
}
