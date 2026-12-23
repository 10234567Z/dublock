# DubLock privacy and consent

DubLock compares lip movement to help you time replacement dialogue. Use it only with one consenting adult performer (18+). Agree on recording, face tracking, audio reuse, edits and sharing before you start. Never use it for covert monitoring, identification or medical decisions.

## Before you start

Choose the tracker before opening a shot. It also processes your takes. Explain the selected tracker’s data flow to the performer and get their consent. **Choose MediaPipe to avoid sending any requests to Presage.**

Files and examples need no camera or microphone. Cancel capture or hide the tab to stop. You can revoke permissions in your browser’s site settings.

- **Film a silent shot** is optional. If you choose it, confirm you are filming yourself alone, then enable the camera for a preview. No microphone or tracking is involved. Starting the countdown records a silent video after three seconds. Stop filming after 1.2–15 seconds; the camera shuts off automatically at the limit. The preview also times out after one minute of inactivity. Review, retake or discard before separately agreeing to measurement. The silent MP4 stays in this tab as your original picture, including if analysis fails and you want to retry. **Save original** downloads a separate silent MP4 without analysis. A dubbed MP4 export includes that picture.
- **Rehearse** and **Record take** each request separate consent. Live tracking starts after confirmation and includes setup and countdown. Rehearsal uses only the camera. A voiced take also uses the microphone to check levels and record the line. Both discard camera frames after tracking.

Render the intended section of a non-destructively edited clip before importing it. An MP4 or MOV can keep media outside the section its player shows. DubLock checks the selected picture track’s edit list before copying frames. For a filmed replacement, it also limits decoded audio to the playback interval and rejects unsupported edits. These checks cannot remove private material visible or audible within that interval. Review every export before sharing.

## Where data goes

**MediaPipe (hosted or local).** The browser runs the face model and measures lip motion. DubLock does not upload your media, cues or tracking results. The public site loads files such as the model and examples from GitHub Pages. [GitHub logs visitors’ IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) for security.

Google’s [MediaPipe Tasks notice](https://ai.google.dev/edge/mediapipe/solutions/privacy) says input data stays on-device and the APIs send Google performance and usage metrics for diagnostics and improvement. The studio discloses this before analysis. Our Chromium tests observed no requests to Google with this web build. That observation cannot establish what all browsers and versions send. See [Google’s privacy policy](https://policies.google.com/privacy) for retention and controls. Decline tracking by closing the dialog.

**SmartSpectra (local installation only).** When a key is configured, this may be preselected. The browser sends full video frames and timestamps over a loopback connection to a process on the same computer. That process keeps the API key out of the browser and returns lip measurements and tracking statistics. Audio and cue text stay in the browser.

The [SDK configuration](../server/presage/session.ts) requests only `FACE_LANDMARKS` and disables [session and device readiness telemetry](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy). **An authenticated native session has not yet been tested end to end.** The following describes Presage’s published behavior:

- The [SmartSpectra SDK Privacy Policy](https://presagetech.com/legal/privacy-policy#b) says images, video and face landmarks stay on the device. Authentication, model delivery and usage reporting can send credentials, hashed device identifiers, SDK version, IP address, session IDs, times and measurement counts to Presage in the US.
- DubLock uses no cloud AI for editing, supplies no prompts and makes no on-demand Insights requests. Presage says automatic AI Insights cannot be switched off with telemetry. Its [Insights documentation](https://presagetech.com/docs/smartspectra-sdk/llm-insights) lists pulse, heart-rate variability and breathing measurements, which DubLock does not request. Presage can send those measurements and prompts to Anthropic and store requests and responses. Whether this landmarks-only setup triggers any automatic requests is unverified.

## Retention and deletion

DubLock keeps the working shot, cue, lip measurements, tracking counts, timing and replacement audio in memory. It ignores the original soundtrack. **Discard shot** or **Retake** drops the newly filmed picture before analysis. **Delete take** drops a replacement or rehearsal and its measurements. **End session → Clear session**, reload or close the tab to discard the whole session. The browser controls when memory is reclaimed. After a download starts, a temporary local link to the export remains valid for up to 30 seconds to let the browser finish saving it.

Delete originals, downloaded MP4 or WAV files and any shared or backed-up copies separately. Clearing the studio does not erase provider records.

Under [Presage’s SDK policy](https://presagetech.com/legal/privacy-policy#b) §§10–11:

- Usage records, telemetry and logs can remain up to 365 days. Security and audit records can remain up to seven years. Backups expire within 90 days.
- Presage’s [telemetry documentation](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy#storage-and-retention) separately says full device readiness reports and their access logs have **no automatic expiration configured**. Its policies govern deletion. DubLock disables SDK telemetry and does not run the SDK’s device readiness check.
- Developer account data and Insights stay while the account is active, and authentication and device records while registration is active. Presage states these are deleted within 60 days of developer account closure. Billing, legal and dispute-related exceptions apply.
- De-identified or aggregated information can remain indefinitely. Contact [Presage support](mailto:support@presagetech.com) for access or deletion. They may need help locating a session from the developer who owns the key.

## Examples

The examples use ISSAI SpeakingFaces recordings under CC BY 4.0. See the [credits and edits](../public/examples/credits.txt).
