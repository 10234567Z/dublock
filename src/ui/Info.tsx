import { ExternalLink, LockKeyhole, Mic, ScanFace, Video } from 'lucide-react'
import { base, repo, Dialog } from './shared'
import type { Sensor } from '../domain/model'

function MetricsNotice() {
  return <>Google may receive MediaPipe{' '}
    <a href="https://ai.google.dev/edge/mediapipe/solutions/privacy" target="_blank" rel="noreferrer">usage and performance metrics</a>.</>
}

export function TrackerNote({ sensor }: { sensor: Sensor }) {
  return sensor === 'presage' ? <>
    <p>SmartSpectra keeps video and face landmarks on this computer. Presage receives account, device and usage data. SDK telemetry is off. Sessions can use credits.</p>
    <p>Aim for steady light and 30 fps. A sustained rate below about 25 fps can interrupt tracking.</p>
    <p>Presage’s automatic AI Insights can send health readings to Anthropic and cannot be disabled.
      We request only face landmarks. It’s unclear whether this triggers Insights.{' '}
      <a href="https://presagetech.com/legal/privacy-policy#b" target="_blank" rel="noreferrer">SDK privacy policy</a></p>
  </> :
    <p>MediaPipe measures lip motion in this browser. Your media stays here. <MetricsNotice /></p>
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
      <p>The hosted studio uses a local MediaPipe model. <MetricsNotice /> GitHub Pages serves the site and logs IP addresses for security.
        Your clips and measurements stay on your device.</p>
      <h3>Optional local SDK</h3>
      <TrackerNote sensor="presage" />
      <p>We submit no prompts or on-demand requests for Insights.</p>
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
        Match your dashed orange outline to the solid white picture outline. If you already filmed a second take, import its video with sound.</p>
      <p>Pause to compare the measured lip opening in words. Narrow, parted and open describe the gap between the lips relative to eye distance.</p>
      <p><b>Picture closures</b> marks brief moments when the original lips narrow. Select one to zoom in.
        In silent rehearsal, close your lips as each white dot crosses the line. With reduced motion, follow the picture instead.
        Rehearse twice, then choose Raw to compare your two attempts at each cue.</p>
      <h3><Mic /> 03 &nbsp; Trust your ears</h3>
      <p>Choose Focus lips to compare both outlines on the picture. Switch between Raw and Adjusted. A positive shift delays the voice. A negative shift plays it earlier.
        Different pacing or a gap in tracking can defeat one shift. Nudge the timing or try another take.</p>
      <p>When available, <b>Check closure</b> zooms to a frame where the picture lips narrow while the raw take stays open. Compare both timings on that frame, then listen to the whole shot.</p>
      <p>MP4 keeps the picture and replaces all original sound. WAV saves only your new audio. Save before closing.</p>
      <div className="key-row"><kbd>Ctrl+Enter</kbd> Play / pause on studio buttons and sliders</div>
      <p>Press ← / → on the picture or timeline sliders to step one frame. The same keys work outside controls, where Space plays or pauses. Escape closes a dialog or cancels capture.</p>
      <a className="text-link" href={`${base}demo/`} target="_blank" rel="noreferrer">Watch the demo <ExternalLink /></a>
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
