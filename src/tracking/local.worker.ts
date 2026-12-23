import { FaceLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import modelAssetPath from './face_landmarker.task?url'
import { lips } from '../domain/geometry.ts'
import type { Update } from './wire.ts'

function send(update: Update) {
  self.postMessage(update)
}

async function start() {
  const detector = await FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 2, // abstain if a second face appears
    minFaceDetectionConfidence: 0.6,
    minFacePresenceConfidence: 0.6,
  })
  self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; t: number }>) => {
    const { frame, t } = data
    try {
      // MediaPipe requires increasing, positive timestamps, including during count-in.
      const faces = detector.detectForVideo(frame, t + 30001).faceLandmarks
      const points = faces.length === 1
        ? faces[0].map(p => ({ x: p.x * frame.width, y: p.y * frame.height })) : []
      send({ type: 'reading', sample: lips(points, frame.width, frame.height, t), t })
      send({ type: 'accepted' })
    } catch {
      send({ type: 'error', message: 'Could not measure this frame. Try a smaller H.264 clip.' })
    } finally {
      frame.close()
    }
  }
  send({ type: 'ready' })
}

start().catch(() => send({ type: 'error',
  message: 'Could not load on-device tracking. Use a recent Chrome or Edge with WebGL 2 enabled.' }))
