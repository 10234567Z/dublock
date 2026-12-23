import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'

const ffmpeg = process.env.FFMPEG
if (ffmpeg) test('silent camera recording, seeking, export, cap and cancellation in Chromium', async t => {
  const { chromium } = await import('@playwright/test')
  const { createServer } = await import('vite')
  await mkdir('.local/silent-picture', { recursive: true })
  const dir = await mkdtemp(resolve('.local/silent-picture/run-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const camera = `${dir}/camera.y4m`
  execFileSync(ffmpeg, ['-loglevel', 'error', '-i', 'public/examples/line/shot.mp4',
    '-t', '2', '-vf', 'scale=320:-2,fps=20', '-pix_fmt', 'yuv420p', camera])
  const server = await createServer({
    configFile: false, cacheDir: `${dir}/vite`, server: { host: '127.0.0.1', port: 0 }, appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: ['mediabunny', '@mediabunny/aac-encoder'] },
    plugins: [{
      name: 'test-media',
      resolveId: id => id === '/test-media.js' ? id : null,
      load: id => id === '/test-media.js' ? "export * from 'mediabunny'" : null,
    }],
  })
  t.after(() => server.close())
  server.middlewares.use('/', (_, res) => res.end('<!doctype html>'))
  await server.listen()
  const browser = await chromium.launch({ args: [
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${camera}`,
  ] })
  t.after(() => browser.close())
  for (const fallback of [false, true]) {
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(server.resolvedUrls!.local[0])
    const result = await page.evaluate(async fallback => {
      const path = '/src/media/silentPicture.ts'
      const { recordSilentPicture }: typeof import('../src/media/silentPicture.ts') = await import(path)
      const exportPath = '/src/media/export.ts'
      const { muxTake }: typeof import('../src/media/export.ts') = await import(exportPath)
      const bunny = '/test-media.js'
      const { Input, BlobSource, MP4, CanvasSink, EncodedPacketSink }: typeof import('mediabunny') = await import(bunny)
      if (fallback) {
        const supports = VideoEncoder.isConfigSupported.bind(VideoEncoder)
        VideoEncoder.isConfigSupported = config => config.codec.startsWith('avc')
          ? Promise.resolve({ supported: false, config }) : supports(config)
      }
      const [track] = (await navigator.mediaDevices.getUserMedia({ video: true })).getVideoTracks()
      const cancel = new AbortController()
      const canceled = await recordSilentPicture(track, cancel.signal, () => cancel.abort())
      const abort = await canceled.done.catch(error => error.name)
      const job = new AbortController()
      const times: number[] = []
      const recording = await recordSilentPicture(track, job.signal, ms => {
        times.push(ms)
        if (ms >= 1300) void recording.finish()
      })
      const file = await recording.done
      const same = await recording.finish() === file
      const video = document.createElement('video')
      video.src = URL.createObjectURL(file)
      await new Promise<void>((resolve, reject) => {
        video.onerror = () => reject(video.error)
        video.onloadedmetadata = () => { video.currentTime = 0.8 }
        video.onseeked = () => resolve()
      })
      URL.revokeObjectURL(video.src)
      const input = new Input({ source: new BlobSource(file), formats: [MP4] })
      const picture = (await input.getPrimaryVideoTrack())!
      const codec = await picture.getCodec()
      const silent = !(await input.getAudioTracks()).length
      const decoded = !!await new CanvasSink(picture).getCanvas(0.5)
      const duration = await picture.computeDuration()
      input.dispose()
      const muxed = await muxTake(file, { sampleRate: 48000, samples: new Float32Array(64000) })

      // Drive the same encoder with irregular camera timestamps, including
      // a duplicate and a frame straddling the 15 s boundary.
      const frames: VideoFrame[] = []
      let releases = 0
      const canvas = new OffscreenCanvas(320, 240)
      canvas.getContext('2d')!.fillRect(0, 0, 100, 100)
      Object.assign(window, { MediaStreamTrackProcessor: new Proxy(Object, {
        construct() {
          const readable = new ReadableStream<VideoFrame>({
            pull(controller) {
              const time = [0, 40, 40, 115, 14950, 15100][frames.length]
              if (time === undefined) return
              const frame = new VideoFrame(canvas, { timestamp: 2e6 + time * 1000 })
              frames.push(frame)
              controller.enqueue(frame)
            },
            cancel() { releases++ },
          }, { highWaterMark: 0 })
          return { readable }
        },
      }) })
      const capped = await recordSilentPicture(track, job.signal, () => {})
      const cappedInput = new Input({ source: new BlobSource(await capped.done), formats: [MP4] })
      const cappedTrack = (await cappedInput.getPrimaryVideoTrack())!
      const end = await cappedTrack.computeDuration()
      const timestamps = []
      for await (const packet of new EncodedPacketSink(cappedTrack).packets()) timestamps.push(Math.round(packet.timestamp * 1000))
      cappedInput.dispose()
      const broken = await recordSilentPicture(track, job.signal, () => {})
      // The synthetic stream is now out of frames.
      track.dispatchEvent(new Event('ended'))
      const failure = await broken.done.catch(error => error.message)
      const live = track.readyState === 'live'
      track.stop()
      const ended = await recordSilentPicture(track, job.signal, () => {}).catch(error => error.message)
      return { codec, times, same, duration, silent, decoded, exported: muxed.size > 0, abort, live, ended,
        failure, end, timestamps, releases, closed: frames.every(frame => !frame.codedWidth) }
    }, fallback)
    assert.equal(result.codec, fallback ? 'vp9' : 'avc')
    assert.equal(result.times[0], 0)
    assert.ok(result.times.length > 5 && result.duration >= 1.3 && result.duration < 2)
    assert.ok(result.same && result.silent && result.decoded && result.exported)
    assert.equal(result.abort, 'AbortError')
    assert.ok(result.live && result.closed)
    assert.match(result.ended, /live camera/)
    assert.match(result.failure, /stopped sending/)
    assert.equal(result.releases, 2)
    assert.equal(result.end, 15)
    assert.deepEqual(result.timestamps, [0, 40, 115, 14950])
    assert.deepEqual(errors, [])
    await page.close()
  }
})
