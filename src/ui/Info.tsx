import { ExternalLink, LockKeyhole, Mic, ScanFace, Video } from 'lucide-react'
import { base, repo, Dialog } from './shared'
import type { Sensor } from '../domain/model'

export function TrackerNote({ sensor }: { sensor: Sensor }) {
  return sensor === 'presage' ? <>
    <p>SmartSpectra processes frames on this computer. Presage receives account, device and usage data for authentication, model delivery and billing. SDK telemetry is off.</p>
    <p>Use steady, well-lit footage. Aim for 30 fps. A sustained rate below about 25 fps can interrupt tracking.</p>
    <p>Presage describes automatic AI Insights with Anthropic for health measurements. We request only face landmarks, which stay here.{' '}
      <a href="https://presagetech.com/legal/privacy-policy#b" target="_blank" rel="noreferrer">SDK privacy policy</a></p>
  </> :
    <p>MediaPipe measures lip motion in this browser. No account or upload is needed.</p>
}

export function Privacy({ close }: { close: () => void }) {
  return <Dialog title="Your session, your choice" close={close}>
    <div className="explain">
      <h3><Video /> Permission first</h3>
      <p>For adults 18+ only. Use one visible performer who agrees to the recording, lip analysis and intended edit.
        Camera access starts only after confirmation. Silent rehearsal never requests the mic. Stop, leave the tab or finish the line to release devices.</p>
      <h3><LockKeyhole /> What stays here</h3>
      <p>DubLock holds your shot, lip movement, cue text and replacement audio in memory.
        Rehearsal and voice recording discard camera frames after tracking.</p>
      <p>Only <b>Film a silent shot</b> records camera video. It keeps the silent picture in this tab and asks separately before tracking.
        Retake or discard it before analysis, or clear the session afterward. MP4 exports include that picture.</p>
      <p>Delete individual takes or leave the studio to clear the session. Reloading or closing the tab also clears it.
        Downloaded files and your originals stay on disk until you delete them yourself.</p>
      <h3><ScanFace /> Tracking and network</h3>
      <p>The hosted studio uses a local MediaPipe model. Static files, including licensed examples, come from the site host,
        which may log ordinary web requests. Your clips and measurements are never sent to the site.</p>
      <TrackerNote sensor="presage" />
      <p>We supply no prompts or requests for Insights. Presage’s automatic Insights setting is independent of telemetry.
        The studio does not use third-party analytics.</p>
      <a className="text-link" href={`${repo}/blob/main/docs/privacy.md`} target="_blank" rel="noreferrer">Data flow and deletion <ExternalLink /></a>
      <h3>Software</h3>
      <p>MP4 export can use FFmpeg under LGPL 2.1+ to encode AAC when your browser needs it.</p>
      <a className="text-link" href={`${base}licenses/NOTICE.txt`} target="_blank" rel="noreferrer">Licenses and source <ExternalLink /></a>
    </div>
  </Dialog>
}

export function Guide({ close }: { close: () => void }) {
  return <Dialog title="Record one line at a time" close={close}>
    <div className="explain">
      <h3><Video /> 01 &nbsp; Start with the picture</h3>
      <p>Trim to a single 1.2–15 second shot. Leave a little room on both ends.
        One well-lit face, looking forward, gives the clearest timing. The original sound is ignored.</p>
      <p>No clip handy? Choose <b>Film a silent shot</b> on the home page. Say a line with the mic off. Review it, then confirm lip tracking.</p>
      <h3><ScanFace /> 02 &nbsp; Follow the lips</h3>
      <p>Type a cue if you know the line. Rehearse silently with the camera or record it with the mic.
        Match the orange shape to the white one. If you already filmed a second take, import its video with sound.</p>
      <h3><Mic /> 03 &nbsp; Trust your ears</h3>
      <p>Choose Focus lips to compare both outlines on the picture. Switch between Raw and Adjusted. A positive shift delays the voice. A negative shift plays it earlier.
        Different pacing or a gap in tracking can defeat one shift. Nudge the timing or try another take.</p>
      <p>MP4 keeps the picture and replaces all original sound. WAV saves only your new audio. Save before closing.</p>
      <div className="key-row"><kbd>Ctrl+Enter</kbd> Play / pause on studio buttons and sliders</div>
      <p>Outside controls, press Space to play or pause, or ← / → to step 40 ms. Escape closes a dialog or cancels capture.</p>
      <a className="text-link" href={`${base}demo/`}>Watch the demo <ExternalLink /></a>
    </div>
  </Dialog>
}

export function ExampleCredit() {
  return <a className="credit" href={`${base}examples/credits.txt`} target="_blank" rel="noreferrer">ISSAI SpeakingFaces · CC BY 4.0</a>
}

export function LocalSetup() {
  return <details className="setup">
    <summary>How to use SmartSpectra</summary>
    <p>Run DubLock on your computer with a Presage key in <code>.env.local</code>.
      The local server keeps it out of the browser. The hosted page uses MediaPipe.</p>
    <a className="text-link" href={`${repo}#run-with-smartspectra`} target="_blank" rel="noreferrer">Local setup <ExternalLink /></a>
  </details>
}
