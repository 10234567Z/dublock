import { useState } from 'react'
import { AudioLines, Camera, Download, Film, Mic, MicOff, Upload } from 'lucide-react'
import type { Sensor, TrackingLog } from '../domain/model'
import type { Shot } from '../media/clip'
import { activeShift, timingChoice, trimNotice, type Take } from '../domain/take'
import { TrackerNote } from '../ui/Info'
import { Dialog } from '../ui/shared'

export type Method = 'file' | 'camera' | 'rehearsal'

function Counters({ label, log, count }: { label: string; log: TrackingLog; count: number }) {
  const sdk = log.native
  return <div className="counters">
    <h3>{label}</h3>
    <dl>
      <dt>Frames submitted</dt><dd>{log.frames}</dd>
      {sdk && <>
        <dt>Accepted by SDK</dt><dd>{sdk.accepted}</dd>
        <dt>Flow limiter drops</dt><dd>{sdk.dropped}</dd>
        <dt>Landmark sets</dt><dd>{sdk.landmarks}</dd>
        <dt>Matched timestamps</dt><dd>{sdk.mapped}</dd>
        <dt>Unmatched or repeated</dt><dd>{sdk.landmarks - sdk.mapped}</dd>
        <dt>Stable sets without reset</dt><dd>{sdk.stable}</dd>
        <dt>Tracking resets</dt><dd>{sdk.resets}</dd>
        <dt>Largest mesh</dt><dd>{sdk.points} pts</dd>
      </>}
      <dt>Usable observations</dt><dd>{log.usable}</dd>
      {log.camera && <>
        <dt>Camera callbacks</dt><dd>{log.camera.callbacks}</dd>
        <dt>Skipped for spacing</dt><dd>{log.camera.rateLimited}</dd>
        <dt>Skipped while busy</dt><dd>{log.camera.callbacks - log.camera.rateLimited - log.frames}</dd>
        <dt>Shot sample rate</dt><dd>{(count * 1000 / log.camera.durationMs).toFixed(1)} / s</dd>
        <dt>Received by shot end</dt><dd>{log.camera.receivedByEnd} / {count}</dd>
        <dt>Median frame to result</dt><dd>{log.camera.medianDelayMs === undefined ? '—' : `${log.camera.medianDelayMs} ms`}</dd>
      </>}
      <dt>Samples on clip clock</dt><dd>{count}</dd>
    </dl>
  </div>
}

export function Inspector({ shot, take, close }: { shot: Shot; take?: Take; close: () => void }) {
  return <Dialog title="Tracking details" close={close} className={take?.log ? 'inspector-pair' : ''}>
    {shot.log.native ? <p><b>SmartSpectra {shot.log.native.version} · FACE_LANDMARKS</b><br />
      The local SDK reports points in pixels. Unstable or reset results leave gaps.</p> :
      <p>MediaPipe Face Landmarker · on-device browser tracking. The local SmartSpectra SDK is inactive.</p>}
    <div className="passes">
      <Counters label="Original picture" log={shot.log} count={shot.samples.length} />
      {take?.log && <Counters label={take.source === 'rehearsal' ? `Rehearsal ${take.id} · Camera`
        : `Take ${take.id} · ${take.source === 'file' ? 'Imported video' : 'Camera & mic'}`}
        log={take.log} count={take.samples.length} />}
    </div>
    {take?.log?.camera ? <p>Camera totals include setup. Shot samples exclude the countdown. Late results still enter the edit.
      Delay runs from camera timestamp to tracking response and excludes mic latency.</p>
      : <p>Missing or unsuitable readings leave gaps. These counts stay in memory for this session.</p>}
    {take && take.match.verdict !== 'unmeasured' && <p>Similarity {take.match.score.toFixed(2)} on a 0–1 scale.
      This measures correlation between lip movements. {take.pcm ? 'Listen to check the timing.' : 'Compare the outlines to check the timing.'}</p>}
  </Dialog>
}
export function Permission({ sensor, method, close, begin }: {
  sensor: Sensor; method: Method; close: () => void; begin: () => void
}) {
  const [ok, setOk] = useState(false)
  const importing = method === 'file', voice = method === 'camera'
  return <Dialog title={importing ? 'Import a filmed take' : voice ? 'Record a take' : 'Silent rehearsal'} close={close}>
    <div className="devices">
      {importing ? <><Film /> Video with sound</> :
        <><Camera /> Camera <span>+</span> {voice ? <><Mic /> Microphone</> : <><MicOff /> Mic off</>}</>}
    </div>
    <p>{importing
      ? 'Choose a separate 1.2–15 second recording of the same line. We’ll compare the face to the shot and keep the new audio.'
      : `Face the camera alone in good light. After the countdown, ${voice ? 'say the line aloud' : 'mouth the line silently'} with the picture. Follow the white outline.`}</p>
    <TrackerNote sensor={sensor} />
    <p>{!importing && 'Camera frames are discarded after tracking. Cancel or leave the tab to stop. '}
      Lip movement{method !== 'rehearsal' ? ' and your new audio' : ''} stay in memory until you delete the take, end the session or close the tab.</p>
    <label className="agree"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} />
      <span>{importing ? 'I have the adult performer’s permission for this analysis, audio reuse and data use.'
        : `I’m 18+ and agree to ${voice ? 'camera tracking, microphone recording' : 'camera tracking'} and the data use described above.`}</span>
    </label>
    <button className="btn primary full" disabled={!ok} onClick={begin}>{importing ? <><Upload /> Choose take</>
      : voice ? <><Mic /> Enable camera & mic</> : <><Camera /> Enable camera</>}</button>
  </Dialog>
}

export function Export({ take, duration, save, close }: {
  take: Take; duration: number; save: (format: 'wav' | 'mp4') => void; close: () => void
}) {
  const trim = trimNotice(take.pcm, activeShift(take), duration)
  return <Dialog title="Save the take" close={close}>
    <div className="devices"><AudioLines /> Take {take.id} <span>·</span>
      {timingChoice(take)}</div>
    <p>MP4 keeps the original picture and replaces its entire soundtrack. WAV saves the new mono sound alone.
      Both use the timing you’re previewing and end with the shot.</p>
    {trim && <p><b>{trim}</b></p>}
    <p>Downloads stay on your device. Delete them separately.</p>
    <div className="sheet-actions">
      <button onClick={() => save('mp4')} className="btn primary"><Download /> Save MP4</button>
      <button onClick={() => save('wav')} className="btn secondary"><Download /> Save WAV</button>
    </div>
  </Dialog>
}

export function Clear({ single, clear, close }: {
  single?: number; clear: () => void; close: () => void
}) {
  return <Dialog title={single ? `Delete take ${single}?` : 'End this session?'} close={close}>
    <p>{single ? 'This removes the selected take and its timing from memory.'
      : 'The shot, your cue and every take will be cleared. Save anything you want to keep first.'} Originals and downloads are unaffected.</p>
    <div className="sheet-actions">
      <button className="btn secondary" onClick={close}>Cancel</button>
      <button className="btn primary" onClick={clear}>{single ? 'Delete take' : 'Clear session'}</button>
    </div>
  </Dialog>
}
