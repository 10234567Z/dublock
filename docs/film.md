# Two readings, one shot

[Watch the film](https://10234567z.github.io/dublock/demo/) · [MP4](../public/demo/dublock.mp4) · [English WebVTT](../public/demo/dublock.en.vtt) · [SRT](../public/demo/dublock.en.srt) · [Chapters](../public/demo/chapters.vtt)

The film follows a deliberately muted shot. The two readings come from different days of the ISSAI SpeakingFaces dataset. The speaker did not record an endorsement. See the [CC BY 4.0 credits, consent source and edits](../public/examples/credits.txt).

## Listen for the closing lips

- [00:19 · Raw](../public/examples/line/raw.mp4). New performance under the original picture at zero shift.
- [00:32 · Hold](https://10234567z.github.io/dublock/demo/#freeze). Around 1.37 s into the shot, the first speaker’s lips are closed while the same person’s second reading is still open. The white and orange curves come from the two measurements.
- [00:48 · Adjusted](../public/examples/line/corrected.mp4). Moving the second reading 240 ms earlier brings those closures together. The studio computed this offset from the two clips.
- [00:51 · Pace](https://10234567z.github.io/dublock/demo/#pace). A different speaker reads “Help me open the entrance window” twice. The four local estimates are +40, +180, +100 and −20 ms. The app asks for review.
- [01:01 · Rehearsal](https://10234567z.github.io/dublock/demo/#camera). The camera permission dialog and SmartSpectra configuration show the local setup. All measurements in this film are **MediaPipe on recorded files**. No authenticated live Presage measurement is claimed. The [live verification procedure](verification.md) is separate.
- [01:19 · Download](https://10234567z.github.io/dublock/demo/#export). Playback from the MP4 saved by the browser. The following check refers to the compressed video packets of that export. The surrounding 1080p walkthrough is a separately encoded film.

## Reproduce the comparison

1. After `npm ci`, start the [studio](../README.md#run-with-smartspectra). Select MediaPipe, open [`shot.mp4`](../public/examples/line/shot.mp4) and import [`take.mp4`](../public/examples/line/take.mp4) with **Import filmed take**. Or open the [preselected example](https://10234567z.github.io/dublock/?example=line) and confirm.
2. Export once at **Raw** and again at **Adjusted**. Keep the same image through both edits. You can compare your result against the published source from the repository root:

   ```sh
   npm run check:export
   npm run check:export -- public/examples/line/shot.mp4 /path/to/your-export.mp4
   ```

3. The included source has 58 H.264 packets and no sound. The included raw and adjusted exports have the same 58 compressed video packets in decode order, with one new AAC track. The SHA-256 of the concatenated picture payloads is `bbddacf17685e276d457e7975bbcd2ca1c777aeba637a478edfdb3e672106b5d`. The MP4 containers themselves differ. The check verifies picture bytes and audio track format; use your ears for sync.

The two home-page previews preserve the exports used for the [v0.1.0 film](https://github.com/10234567Z/dublock/releases/tag/v0.1.0). The [importer now respects the end of an audio edit](../src/media/voice.ts). In a fresh Chromium run with the same inputs this changed 28 quiet PCM samples near the end of the adjusted take, before AAC encoding. The raw audio, −240 ms decision and all picture packets were unchanged. Newly encoded AAC bytes can also vary by encoder.

To prepare the inputs from the pinned [source archives](../public/examples/credits.txt), extract the two `sub_*_ia` directories under a common parent. With FFmpeg available, `node scripts/prepare-examples.mjs /path/to/parent` recreates the four inputs. This overwrites those files. A different FFmpeg build can produce different bytes.
