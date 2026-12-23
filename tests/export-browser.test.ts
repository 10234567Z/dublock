import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import test from 'node:test'

// Set FFMPEG to a local executable and install Playwright Chromium to run the real codec round trip.
const ffmpeg = process.env.FFMPEG
if (ffmpeg) test('Chromium copies H.264 and VP9 packets and replaces the original tone with timed AAC', async t => {
  const { chromium } = await import('@playwright/test')
  const { createServer } = await import('vite')
  const { Input, BlobSource, EncodedPacketSink, MP4, WEBM } = await import('mediabunny')
  // A different set of prebundled dependencies here must not evict the
  // MediaPipe worker from a running npm run dev instance.
  const cacheDir = await mkdtemp('node_modules/.dublock-codec-')
  const server = await createServer({
    configFile: false, cacheDir, server: { host: '127.0.0.1', port: 0 }, appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: ['mediabunny', '@mediabunny/aac-encoder'] },
  })
  t.after(async () => {
    await server.close()
    await rm(cacheDir, { recursive: true, force: true })
  })
  server.middlewares.use('/', (_, res) => res.end('<!doctype html>'))
  await server.listen()
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls!.local[0])

  async function inspect(bytes: Buffer) {
    const input = new Input({ source: new BlobSource(new Blob([Uint8Array.from(bytes)])), formats: [MP4, WEBM] })
    try {
      const video = await input.getPrimaryVideoTrack()
      assert.ok(video)
      const packets = []
      for await (const packet of new EncodedPacketSink(video).packets()) packets.push(packet.data)
      return { packets, audio: await Promise.all((await input.getAudioTracks()).map(a => a.getCodec())) }
    } finally {
      input.dispose()
    }
  }

  for (const mp4 of [true, false]) {
    const clip: Buffer = execFileSync(ffmpeg, [
      '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=96x64:r=10:d=1',
      '-f', 'lavfi', '-i', 'sine=f=330:d=1',
      ...(mp4 ? ['-c:v', 'libx264', '-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']
        : ['-c:v', 'libvpx-vp9', '-c:a', 'libopus', '-f', 'webm']), 'pipe:1',
    ])
    const result = await page.evaluate(async b64 => {
      const path = '/src/media/export.ts'
      const { muxTake }: typeof import('../src/media/export.ts') = await import(path)
      const source = new Blob([Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))])
      const samples = Float32Array.from({ length: 48000 }, (_, i) =>
        i < 12000 ? 0 : 0.5 * Math.sin(i * 2 * Math.PI * 880 / 48000))
      const progress: number[] = []
      const file = await muxTake(source, { samples, sampleRate: 48000 }, n => progress.push(n))
      return { bytes: Array.from(new Uint8Array(await file.arrayBuffer())), progress }
    }, clip.toString('base64'))
    assert.equal(result.progress[0], 0)
    assert.equal(result.progress.at(-1), 1)
    assert.deepEqual(result.progress, [...result.progress].sort((a, b) => a - b))
    const bytes = Buffer.from(result.bytes)
    const output = await inspect(bytes)
    assert.deepEqual(output.audio, ['aac'])
    assert.equal(output.packets.length, 10)
    assert.deepEqual(output.packets, (await inspect(clip)).packets)
    const pcm = execFileSync(ffmpeg, ['-loglevel', 'error', '-i', 'pipe:0', '-vn', '-f', 'f32le', 'pipe:1'], { input: bytes })
    const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4)
    assert.ok(Math.abs(samples.findIndex(x => Math.abs(x) > 0.1) - 12000) < 48)
    const tone = samples.slice(18000, 42000)
    const crossings = tone.filter((v, i) => v > 0 && tone[i - 1] <= 0).length
    assert.ok(Math.abs(crossings - 440) <= 1)
  }
})
