# Verification guide

The studio shows one tracker at a time. The target for the live challenge demonstration is **SmartSpectra**. The public site always says **MediaPipe**. There is no recorded signal playback mode in the app.

## 1. Reproduce the timing decision

From the [local setup](../README.md#run-with-smartspectra) or the [public studio](https://10234567z.github.io/dublock/), select MediaPipe and open each example. A fresh analysis runs on the two encoded inputs. These observations are from Chromium on Linux; other decoders, models and trackers may differ.

| Clip | Picture / take samples | Global suggestion | Local window shifts | Decision |
| --- | ---: | ---: | --- | --- |
| One short line | 58 / 61 | −240 ms | −240, −220 ms | Timing match |
| A change of pace | 109 / 106 | +140 ms | +40, +180, +100, −20 ms | Review by ear |

The overlap figure is the fraction of the picture with data from both performances at the candidate offset. The similarity is a clipped correlation score. Neither is a probability. Phrase windows are roughly one second long and do not use word recognition.

Check **Picture closures** on the short line. Select **00.76 s** or **01.33 s** and toggle **Raw** and **Adjusted**. In our run both went from *open* to *narrow*. On the longer line the first two cues moved to *narrow*, but the final cue at **02.55 s** still read *parted*. These are frame comparisons, separate from the full timing decision. Move the take 800 ms later on the short line: the first cue should become *unmeasured* because the take has yet to start.

Run `npm test` to check timing, ambiguity, gaps, geometry, audio placement, export and the SDK adapter contract. The SDK unit tests use controlled events to exercise lifecycle failures and timestamp mapping. They do not authenticate or measure a person. Install Playwright Chromium and build the app for the following checks:

| Command | Inputs | What it establishes |
| --- | --- | --- |
| `npm run test:ui` | Licensed MP4s | Real browser decoding, MediaPipe, two verdicts, seeking, consent, editing, saving and deletion |
| `FFMPEG=/path/to/ffmpeg npm run test:ui` | Same files, plus Chromium file-backed camera and mic | Silent reference, rehearsal, recording, cancellation, export and device teardown with prerecorded inputs |
| `FFMPEG=/path/to/ffmpeg npm test` | Licensed footage and generated codec test patterns | Camera video encoding and seeking, H.264 and VP9 packet preservation and timed AAC replacement |
| `npm run test:presage` | Licensed MP4s and **your key** | Real SDK authentication, landmark callbacks and usable motion for both files; may use credits |
| `FFMPEG=/path/to/ffmpeg npm run test:presage:rehearsal` | One licensed picture and a **prerecorded** camera input, **your key** | Exercises the SDK through the camera path, checks on-screen feedback, in-shot delivery and device release; may use credits |
| `npm run build:pages` followed by `npm run test:pages` | Static build served at `/dublock/` | Film seeking and captions, the studio link, example analysis, encoder and picture packet identity, with no Node bridge |

The two `test:presage` commands are independent opt-ins. Each needs `npm run build`, Playwright Chromium, a configured key with `FACE_LANDMARKS` access, the installed 3.5.0 native runtime and a free local port 4272. **Budget two potentially billable SDK sessions per command.** Neither requests your physical devices. The second uses FFmpeg to feed the licensed second reading to Chromium, checks for usable lips while the picture is playing and prints aggregate timing counts. This tests the camera code path. Only an in-person run can establish a live response to a performer.

The project site is served from the root of this repository’s `gh-pages` branch. The build for it is `dist-pages/dublock/`, separate from the local SDK build in `dist/`. `npm run test:pages -- --live` runs the static checks against the published site. It fetches public assets and uses the bundled example only.

## 2. Verify the camera in person

Only proceed after the adult performer agrees to the [data flow](privacy.md). Get separate permission to record or publish any footage. For a private test, no screen recording is needed. Use the browser and server on the same computer, close other camera apps and keep this tab visible.

- From the local server, open a 4–8 second shot of yourself or choose **Film a silent shot**. Try “Put the blue mug back, please.” Use a frontal view, steady light and a little room at each end. Filming the original should request only the camera. Check that the camera turns off when you reach the review screen.
- In the camera preview, wait a second for **Preview · … fps**. This counts video callbacks over elapsed browser time. A slow preview is a reason to check lighting and close heavy tabs. It cannot predict the encoded frame rate or SDK throughput. Preview, filming and review use no SDK credits.
- Select **SmartSpectra** and confirm lip tracking. The label above the picture must show that tracker. The first pass measures the recorded file. The next two steps exercise the live signal.
- Open **Tracking details**. Record the SDK version and totals for accepted frames, flow drops, landmark sets, mapped timestamps, stable sets, mesh size and usable samples. Confirm the white contour lies on the lips at several different frames using **Focus lips**.
- Start **Rehearse**. Show that a missing face prevents the countdown. Face the lens and move your lips deliberately. The camera preview, rate, orange contour and timing trace should change together. Look away briefly during the performance and check for a gap. Rehearsal should never request the mic.
- If the picture has closures, time your lips to the dots under the picture. Each mark follows the picture clock. The label uses the nearest camera observation within 68 ms once the camera clock has passed that window. Missing data stays unmeasured. The final result includes late corrections. With reduced motion, only the text updates. Try another rehearsal, then inspect **Raw** to see both original readings at each cue.
- Reopen **Tracking details**. Compare total observations with **Samples on clip clock**. The latter excludes the countdown. **Received by shot end** counts how many of those usable samples reached the browser in time for feedback. Zero means only late results survived. The camera rate on the monitor counts usable responses received in the last second. The inspector reports usable samples per second of the shot and the median time from the browser’s camera timestamp to receipt of a usable reading. This includes browser and bridge latency. It cannot measure absolute microphone latency.
- **Camera callbacks** counts video frames delivered to the app, including setup. The browser skips frames spaced less than 22 ms apart or received while the tracker is still accepting the previous frame. Subtract both skip counts to get **Frames submitted**. **Accepted by SDK** and native **Flow limiter drops** are separate stages. The browser cannot count frames the camera or browser dropped before the callback.
- Start **Record take** and say the same line. Try a delayed start and then a closer reading. Listen to both edits on speakers or wired headphones. Timing should stay raw until changed. Check both ends for missing syllables. If the measurement fails, keep the failure visible and investigate it before relying on the suggestion.
- Check that completion, cancellation and switching tabs release both devices. Remove the takes, clear the session and reload. Downloaded files should remain available only where you saved them.

For public evidence, capture an uninterrupted segment showing the selected tracker, the consenting performer responding to the count, moving contours and sample rate, and **Tracking details** for the completed take. Keep the key, notifications, private filenames and other people out of the recording. Use a separate shot and recording for the demo if consent covers testing only.

## 3. Diagnose missing measurements

- **No tracker choice:** run `npm run doctor`, check `.env.local` at the repo root and restart. A shell variable takes precedence. Use `127.0.0.1`, not a public host.
- **Authorization or credit error:** check your own Presage dashboard, key, metric entitlement and internet access. Do not share credentials in an issue.
- **No callbacks or mismatched timestamps:** verify the pinned Node SDK, inspect the [capture adapter](../server/presage/session.ts) and rerun the explicit file test. File playback in this mode is paced to its presentation clock. The SDK receives RGBA with a four-byte pixel stride and epoch timestamps in microseconds.
- **Unusable geometry:** Presage’s [Face Analysis model card](https://presagetech.com/docs/smartspectra-sdk/model-cards-and-limitations#face-analysis) specifies 478 pixel coordinates and links to the MediaPipe numbering diagram. See also the [dense mesh example](https://github.com/Presage-Security/SmartSpectra/blob/90f0cbb4018362ddf5e1a6c3ae2875e92e41861e/cpp/samples/dense_facemesh_example/main.cc). DubLock requires at least 468 points, an eye span of 36 tracking pixels and visible lip landmarks. Verify the actual mapping visually before making accuracy claims.
- **Countdown keeps restarting:** three consecutive usable results start the count. Lost tracking, sparse frames, a blocked face status or stalled callbacks reset it. DubLock turns the SDK’s [validation codes](https://presagetech.com/docs/smartspectra-sdk/measurement-quality#reading-the-sdks-live-feedback) into short instructions. Aim for a steady 30 fps; prolonged input below roughly 25 fps can end the session. Try better lighting or close other camera apps. A 24 fps film source can also trigger the warning.
- **Delayed feedback:** in the comparison panel, the white shape is sampled at the camera frame’s original time. If tracking falls more than 180 ms behind, DubLock hides the orange overlay on the moving picture and labels the delayed comparison. A late callback still goes into the right place in the take. With fewer than five camera observations during the shot, silent rehearsal asks for another try. A recorded voice with insufficient tracking is still available for manual timing.
- **No camera:** permission is granted in the browser, independent of the SDK’s own device enumeration. A browser on Windows can connect to a local server in WSL with localhost forwarding. A file test can still check the SDK while the camera is unavailable.
- **Phone footage:** MOV and MP4 can contain different codecs. We verified portrait H.264 with rotation metadata in Chromium on Linux. HEVC decoding depends on the browser and device. For an unsupported file, export the intended shot as an H.264 MP4. On an iPhone, [Settings → Camera → Formats → Most Compatible](https://support.apple.com/en-us/116944) selects H.264 for compatible recording modes.
- **Camera stalls or audio drift:** improve lighting, use built-in or wired devices and close heavy tabs. The live path uses capture time when available, otherwise browser presentation time. Mic buffering and output hardware can add delay. Check by ear and adjust or record again.
