# DubLock

**Keep the shot. Redo the line.** A dialogue replacement studio for a close-up with missing sound. Rehearse against the original lips, record your own voice, listen to a timing suggestion and save the shot with a new soundtrack.

[Open the studio](https://10234567z.github.io/dublock/) · [Watch the demo](https://10234567z.github.io/dublock/demo/) · [Try the two recordings](https://10234567z.github.io/dublock/?example=line) · [Privacy](docs/privacy.md)

[![DubLock walkthrough: Keep the shot. Redo the line.](public/demo/poster.jpg)](https://10234567z.github.io/dublock/demo/)

**Tracking status:** GitHub Pages and the film use MediaPipe Face Landmarker in the browser. Local mode integrates the [Presage SmartSpectra Node SDK](server/presage/session.ts). The native 3.5.0 runtime loaded on Linux x64. Authenticated landmark delivery and a physical camera run remain unverified. The film shows the local configuration separately.

## Try the edit

Use current desktop Chrome or Edge. No login, camera or microphone is needed for the examples. Use only with a consenting adult performer.

**Five-second comparison:** On the [home page](https://10234567z.github.io/dublock/), choose **Play both**. You’ll hear the raw voice and then the same recording 240 ms earlier. Both previews are exports; choose **Inspect this edit** to measure the two inputs yourself.

1. Open **Try an example → One short line**. Review the disclosure, confirm and open the studio. Both recordings are measured on each run.
2. Play **Raw**. The voice comes from a second performance of “Open the damper” on a different day. The first MP4 has no audio track.
3. While paused, choose **Check closure**. This finds a frame from the two measurements, around **1.37 s** in our run. You can also scrub there and choose **Focus lips**. The original lips (solid white) are closing. The second take (dashed orange) is still open. Switch to **Adjusted** without moving the playhead. Both labels now read **narrow**. In the filmed run the suggestion was **240 ms earlier**. Listen again.
4. Choose **Export → Save MP4** or **Save WAV**. The MP4 copies the compressed picture and replaces the entire soundtrack. No titles, contours or camera preview are burned in.
5. End the session. Open [A change of pace](https://10234567z.github.io/dublock/?example=pace). The phrase estimates disagree. Select a phrase to inspect it and listen before changing anything.

**Frame by frame:** With either seek slider focused, use ← / → to step through the picture’s actual presentation times. The keys work on variable-rate clips and across tracking gaps. On a wider screen, use the step buttons beside Play. **Ctrl+Enter** toggles playback from a studio button or slider.

**No footage handy?** Choose **Film a silent shot** in desktop Chrome or Edge. Check the camera preview, start the countdown and say “Put the blue mug back, please.” Leave a beat at each end. The microphone stays off. Review the silent video, then choose a tracker and consent to measurement. Try **Rehearse** before you record the voice. This whole exercise works with your own face and words.

**Try to hit the same closures twice.** If the picture has clear moments of lip narrowing, they appear under **Picture closures**. Select a time to inspect the close-up. During silent rehearsal, close your lips as each white dot crosses the line. The readout shows the measured opening of your lips at that moment. Try again: **Raw** compares your last two rehearsals at the same frames. Missing observations stay unmeasured. Reduced-motion mode keeps the readout and hides the moving dots.

**Already have a shot?** Open **one 1.2–15 s video** with a single well-lit, front-facing adult. Use the same performer and the same words. H.264 MP4 is the safest choice; MOV and WebM depend on browser codec support. Limit: 180 MiB per file. The original soundtrack is ignored. If the file contains a non-destructive trim or multiple edits, render just the intended shot into a new file first. [DubLock checks the edit list](src/media/presentation.ts) before copying picture packets that could contain hidden frames.

## Run with SmartSpectra

Use Node.js **22.18+** (24 LTS recommended) and npm. The SDK supports Apple Silicon, Windows x64, and Linux x64 or ARM64 with glibc 2.35+. Install on the machine that runs Node. The browser owns the camera and mic, including when the server runs under WSL.

```sh
git clone https://github.com/10234567Z/dublock.git
cd dublock
npm ci
```

Get your own [Presage developer key](https://physiology.presagetech.com/auth/register) with access to `FACE_LANDMARKS`. Copy [`.env.example`](.env.example) to `.env.local` and set `PRESAGE_API_KEY` there. The file is ignored by Git. Never use a `VITE_` prefix, commit the key or put it in a browser URL. A metered SDK session may consume credits. Read [data handling](docs/privacy.md) first.

```sh
npm run doctor
npm run build
npm start
```

Open **http://127.0.0.1:4173/**. The doctor checks native loading and key presence without authenticating. Restart the server after changing the key. With no key, the browser tracker remains available. `npm run dev` serves the source with the same local bridge.

**Camera and files:** Presage [recommends](https://presagetech.com/docs/smartspectra-sdk/measurement-quality#frame-rate) aiming for 30 fps and staying above roughly 25 fps. The included recordings are 28 fps. Slow or irregular input can terminate a session. DubLock preserves the original timestamps and never duplicates frames to raise the rate.

### Judge walkthrough

**Shortest live check: two SDK sessions.** Each analysis or camera attempt can consume credits. No automated test or example is needed.

1. **Before tracking:** Wait for **SmartSpectra key configured**. Choose **Film a silent shot**, consent to filming and preview the camera. The fps count measures frames displayed in your browser. No SDK session or microphone starts here. Film yourself saying “Put the blue mug back, please.” Leave a beat at each end.
2. **Session 1 · Picture:** Review it, select **SmartSpectra** and confirm lip tracking. Click the tracker name above the shot. Check for the SDK version, mapped timestamps and usable samples in **Tracking details**. The tracker stays fixed throughout the edit.
3. **Session 2 · Camera:** Choose **Rehearse** and consent to camera tracking. Start just out of view, then face the lens. Three consecutive usable readings start the countdown. Mouth the words with the picture. Look for your changing orange contour, rate and closure readings. Move out of view briefly to test tracking loss. After the line, open **Tracking details** and check **Received by shot end**. A zero means no usable shot readings arrived in time. Rehearsal keeps the mic off.

**Optional follow-up:** Rehearse twice to compare attempts, or choose **Record take** and allow both camera and mic. Each starts another SDK session. Listen to **Raw** and **Adjusted**, then try ±10 ms nudges. A positive value delays the voice. Check both ends for trimmed speech. **Delete take** removes a take. **End session → Clear session** releases the edit. Save first.

See the [verification guide](docs/verification.md) for the physical-camera checks, failure cases and test boundaries.

## How lip motion becomes an edit

- [Clip decoding](src/media/clip.ts) uses presentation timestamps. [Capture](src/media/capture.ts) timestamps camera frames against the playing picture, with a separate [AudioWorklet](public/mic.js) for mono PCM. Silent rehearsal never requests audio.
- In local SmartSpectra mode, [the bridge](server/bridge.ts) sends RGBA frames to an isolated Node process over loopback. The [SDK adapter](server/presage/session.ts) requests `FACE_LANDMARKS`, disables telemetry, maps epoch microseconds back to input times and drains pending callbacks on completion. Reset and unstable measurements are excluded. Browser mode uses a separate [MediaPipe worker](src/tracking/local.worker.ts).
- [Geometry](src/domain/geometry.ts) uses eye distance to normalize lip opening, width and two rings of contour points. Rehearsal and voice recording discard camera frames and full meshes. The contours drive the overlay. The [timing engine](src/domain/alignment.ts) compares opening, width and their changes over 80 ms. It searches in 20 ms steps, up to ±800 ms, and checks local windows for conflicting offsets. A reset, a failed lip reading or a gap over 120 ms breaks interpolation.
- [Check closure](src/domain/closure.ts) looks for a brief narrowing between two openings in the original picture. Among those frames, it chooses the largest difference where the unshifted take is more open. It never looks at the proposed offset. The button appears only when there is a suitable comparison. A single frame can reveal a mismatch but cannot establish sync for the full line.
- **Picture closures** uses one measured frame near the middle of each such narrowing, selected from the picture alone. These fixed cues can differ from **Check closure**. For the short example, our run found **0.76 s** and **1.33 s**. The raw take read *open* at both. The adjusted take read *narrow* at both. These labels compare lip openings; they cannot confirm physical contact, recognize words or grade a performance.
- Ambiguous motion, small overlap and changing pace can trigger **Review by ear** or **Unmeasured**. The raw take stays selected by default. [Export](src/media/export.ts) shifts the samples once, trims or pads the ends and writes a mono PCM WAV or an MP4 with AAC.

**Limits.** DubLock cannot infer the words, recover the original sound or fix different pacing with a single shift. Side profiles, multiple people, cuts, occlusion and very small faces give unreliable measurements. Device delays vary. Browser AAC support varies; the fallback encoder uses FFmpeg. AAC can add a partial frame of trailing silence. WAV has the requested sample count. Up to eight takes live in memory per session.

## Evidence and tests

In an [offline GRID evaluation](research/README.md) across 32 speakers, 499 of 872 pairs met the match criteria. Applying the suggestion only to those 499 reduced mean absolute word-start error across **all 872** from **134.22 to 90.70 ms**. Fifty of the 499 suggested edits increased error. That is why the editor leaves the choice to the performer. This measures two annotated word starts on existing landmarks; it does not establish perceived sync or live SDK accuracy.

```sh
npm run build
npm test
npx playwright install chromium
npm run test:ui
```

Set `FFMPEG` to an FFmpeg executable to include the browser codec round trip and recorded-device tests. Regular browser tests disable the SDK key. Two [separate SDK checks](docs/verification.md#1-reproduce-the-timing-decision) each use a key, a production build and up to two potentially billable sessions. `npm run test:presage` measures the two licensed files. `npm run test:presage:rehearsal` also needs `FFMPEG` and feeds the second file through Chromium’s camera path. Neither verifies a physical camera.

## Credits

Built for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09). The examples use separate [ISSAI SpeakingFaces recordings](public/examples/credits.txt), CC BY 4.0. The example speakers have no affiliation with DubLock. [Check the demo exports](docs/film.md) · [Software licenses and source](THIRD_PARTY.md) · [Consent, sharing and deletion](docs/privacy.md).
