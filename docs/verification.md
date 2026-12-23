# Verification guide

The studio shows one tracker at a time. The target for the live challenge demonstration is **SmartSpectra**. The public site always says **MediaPipe**. There is no recorded signal playback mode in the app.

## 1. Reproduce the timing decision

From the [local setup](../README.md#run-with-smartspectra) or the [public studio](https://10234567z.github.io/dublock/), select MediaPipe and open each example. A fresh analysis runs on the two encoded inputs. These observations are from Chromium on Linux; other decoders, models and trackers may differ.

| Clip | Picture / take samples | Global suggestion | Local window shifts | Decision |
| --- | ---: | ---: | --- | --- |
| One short line | 58 / 61 | −240 ms | −240, −220 ms | Timing match |
| A change of pace | 109 / 106 | +140 ms | +40, +180, +100, −20 ms | Review by ear |

The overlap figure is the fraction of the picture with data from both performances at the candidate offset. The similarity is a clipped correlation score. Neither is a probability. Phrase windows are roughly one second long and do not use word recognition.

Run `npm test` to check timing, ambiguity, gaps, geometry, audio placement, export and the SDK adapter contract. The SDK unit tests use controlled events to exercise lifecycle failures and timestamp mapping. They do not authenticate or measure a person. Install Playwright Chromium and build the app for the following checks:

| Command | Inputs | What it establishes |
| --- | --- | --- |
| `npm run test:ui` | Licensed MP4s | Real browser decoding, MediaPipe, two verdicts, seeking, consent, editing, saving and deletion |
| `FFMPEG=/path/to/ffmpeg npm run test:ui` | Same files, plus Chromium file-backed camera and mic | Rehearsal, recording, cancellation and device teardown with prerecorded inputs |
| `FFMPEG=/path/to/ffmpeg npm test` | Generated codec test patterns | Compressed H.264 and VP9 packet preservation and timed AAC replacement |
| `npm run test:presage` | Licensed MP4s and **your key** | Real SDK authentication, landmark callbacks and usable motion for both files; may use credits |
| `npm run build:pages` followed by `npm run test:pages` | Static build served at `/dublock/` | Film seeking and captions, the studio link, example analysis, encoder and picture packet identity, with no Node bridge |

The project site is served from the root of this repository’s `gh-pages` branch. The build for it is `dist-pages/dublock/`, separate from the local SDK build in `dist/`. `npm run test:pages -- --live` runs the static checks against the published site. It fetches public assets and uses the bundled example only.

## 2. Verify the camera in person

Only proceed after the adult performer agrees to the [data flow](privacy.md). Get separate permission to record or publish any footage. For a private test, no screen recording is needed. Use the browser and server on the same computer, close other camera apps and keep this tab visible.

- Open a 4–8 second shot of the same performer through the local server. Use a frontal view, steady light, audible consonants and a little silence at each end. Select **SmartSpectra** and confirm. The label above the picture must show that tracker.
- Open **Tracking details**. Record the SDK version and totals for accepted frames, flow drops, landmark sets, mapped timestamps, stable sets, mesh size and usable samples. Confirm the white contour lies on the lips at several different frames using **Focus lips**.
- Start **Rehearse**. Show that a missing face prevents the countdown. Face the lens and move your lips deliberately. The camera preview, rate, orange contour and timing trace should change together. Look away briefly during the performance and check for a gap. Rehearsal should never request the mic.
- Start **Record take** and say the same line. Try a delayed start and then a closer reading. Listen to both edits on speakers or wired headphones. Timing should stay raw until changed. Check both ends for missing syllables. If the measurement fails, keep the failure visible and investigate it before relying on the suggestion.
- Check that completion, cancellation and switching tabs release both devices. Remove the takes, clear the session and reload. Downloaded files should remain available only where you saved them.

For public evidence, capture an uninterrupted segment showing the selected tracker, the consenting performer responding to the count, moving contours and sample rate, and **Tracking details** for the completed take. Keep the key, notifications, private filenames and other people out of the recording. Use a separate shot and recording for the demo if consent covers testing only.

## 3. Diagnose missing measurements

- **No tracker choice:** run `npm run doctor`, check `.env.local` at the repo root and restart. A shell variable takes precedence. Use `127.0.0.1`, not a public host.
- **Authorization or credit error:** check your own Presage dashboard, key, metric entitlement and internet access. Do not share credentials in an issue.
- **No callbacks or mismatched timestamps:** verify the pinned Node SDK, inspect the [capture adapter](../server/presage/session.ts) and rerun the explicit file test. File playback in this mode is paced to its presentation clock. The SDK receives RGBA with a four-byte pixel stride and epoch timestamps in microseconds.
- **Unusable geometry:** the integration expects a dense face mesh in frame pixels with compatible indices for the lips and eye corners. Pixel units follow Presage’s [dense mesh example](https://github.com/Presage-Security/SmartSpectra/blob/90f0cbb4018362ddf5e1a6c3ae2875e92e41861e/cpp/samples/dense_facemesh_example/main.cc). The geometry check requires at least 468 points, an eye span of 36 tracking pixels and visible lip landmarks. Verify the actual mapping visually before making accuracy claims.
- **No camera:** permission is granted in the browser, independent of the SDK’s own device enumeration. A browser on Windows can connect to a local server in WSL with localhost forwarding. A file test can still check the SDK while the camera is unavailable.
- **Camera stalls or audio drift:** improve lighting, use built-in or wired devices and close heavy tabs. The live path uses capture time when available, otherwise browser presentation time. Mic buffering and output hardware can add delay. Check by ear and adjust or record again.
