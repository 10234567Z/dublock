# DubLock credits and third-party software

DubLock’s studio, timing algorithm and integration code were independently authored. The following credits cover the materials and software used with them.

## Recordings and evaluation

- **Examples:** ISSAI SpeakingFaces, Nazarbayev University (2020), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [recording credits](public/examples/credits.txt) identify the authors, source files, edits and how the two performances are combined. Keep those credits with shared clips and identify any further edits.
- **Evaluation only:** The offline [GRID benchmark](research/README.md#sources-and-attribution) uses CC BY 4.0 word alignments and derived landmarks. The app ships no GRID data.

## Browser distribution

The [browser notices](public/licenses/NOTICE.txt) include the React and Lucide license texts and instructions for obtaining and rebuilding the media libraries. Keep `licenses/` and `examples/credits.txt` with the published app.

| Component | License and source |
| --- | --- |
| Mediabunny and `@mediabunny/aac-encoder` 1.66.8 | [MPL 2.0](public/licenses/MPL-2.0.txt) · [Source](https://github.com/Vanilagy/mediabunny/tree/v1.66.8) |
| FFmpeg in the fallback AAC encoder | [LGPL 2.1 or later](public/licenses/ffmpeg-COPYING.LGPLv2.1.txt) · [FFmpeg notices](public/licenses/ffmpeg-LICENSE.md.txt) · [Source](https://github.com/FFmpeg/FFmpeg/tree/60a2818f76dcd1fee3155b1791304af104a0fc1b) · [Build and relink instructions](https://github.com/Vanilagy/mediabunny/blob/v1.66.8/packages/aac-encoder/README.md#building-and-development) |
| MediaPipe Tasks Vision 0.10.35 and Face Landmarker FP16 v1 | [Apache 2.0](public/licenses/Apache-2.0.txt) · [Source and checksum](public/licenses/MediaPipe.txt) · [Model card](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) |
| Locally served fonts via Fontsource | SIL Open Font License 1.1: [Manrope](public/licenses/Manrope.txt), [Instrument Serif](public/licenses/InstrumentSerif.txt), [IBM Plex Mono](public/licenses/IBMPlexMono.txt) |
| Lucide React icons, including Feather portions | ISC and MIT |
| React, React DOM and Scheduler | MIT |

## Local server

The local server uses `sirv`, `ws` and `tsx` (MIT). The [lockfile](package-lock.json) records installed versions and dependency metadata. Package license files accompany the installed dependencies.

The optional native tracker uses `@smartspectra/node-sdk` 3.5.0, proprietary software © 2026 Presage Security, Inc. d/b/a Presage Technologies, under [Presage’s Terms of Service](https://physiology.presagetech.com/tos). npm installs the SDK and platform runtimes separately from the browser build. Its dependencies include Koffi (MIT) and protobuf.js (BSD-3-Clause).

See `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.txt`, `THIRD_PARTY_FFMPEG.md` and `COPYING.LGPL*` in `node_modules/@smartspectra/node-sdk/`. The platform packages supply replaceable shared libraries from [FFmpeg 6.1.1](https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz) (LGPL 2.1 or later). The browser AAC encoder uses a different build.
