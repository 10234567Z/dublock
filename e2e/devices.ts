import { execFileSync } from 'node:child_process'
import { chromium, expect, test, type Page, type TestInfo } from '@playwright/test'

// Browser plumbing only. These are real recordings sent through Chromium's
// virtual devices; no part of this fixture ships or measures a live person.
export async function withCamera(baseURL: string | undefined, info: TestInfo, run: (page: Page) => Promise<void>) {
  const ffmpeg = process.env.FFMPEG
  test.skip(!ffmpeg, 'Set FFMPEG to an executable to run recorded device input checks.')
  const video = info.outputPath('camera.y4m'), audio = info.outputPath('voice.wav')
  const extract = (...args: string[]) => execFileSync(ffmpeg!, ['-v', 'error', '-y', '-i', 'public/examples/line/take.mp4', ...args])
  extract('-an', '-vf', 'scale=576:384', '-pix_fmt', 'yuv420p', video)
  extract('-vn', '-ar', '48000', '-ac', '1', audio)
  const browser = await chromium.launch({ args: [
    '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${video}`, `--use-file-for-fake-audio-capture=${audio}`,
  ] })
  try {
    const page = await browser.newPage({ baseURL })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('./')
    await run(page)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}
