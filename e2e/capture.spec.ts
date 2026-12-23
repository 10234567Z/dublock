import { execFileSync } from 'node:child_process'
import { chromium, expect, test } from '@playwright/test'
import { button } from './helpers'

// Browser plumbing only. These are real recordings sent through Chromium's
// virtual devices; no part of this fixture ships or measures a live person.
test('camera and mic lifecycle with prerecorded device inputs', async ({ baseURL }, info) => {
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
    await page.goto('./')
    await page.getByLabel('Choose a shot').setInputFiles('public/examples/line/shot.mp4')
    await page.getByRole('checkbox').check()
    await button(page, 'Open in studio').click()
    const tracks = () => page.locator('.camera-preview').evaluate(el => {
      const stream = (el as HTMLVideoElement).srcObject as MediaStream | null
      return stream?.getTracks().map(t => t.kind).sort() ?? []
    })
    for (const voice of [false, true]) {
      await button(page, voice ? 'Record take' : 'Rehearse').click()
      const enable = button(page, voice ? 'Enable camera & mic' : 'Enable camera')
      await expect(enable).toBeDisabled()
      expect(await tracks()).toEqual([])
      await page.getByRole('checkbox').check()
      await enable.click()
      await expect(page.locator('.count')).toBeVisible()
      expect(await tracks()).toEqual(voice ? ['audio', 'video'] : ['video'])
      await expect(page.locator('.on-picture path')).toHaveCount(2)
      await expect(page.locator('.review')).toBeVisible()
      expect(await tracks()).toEqual([])
      expect(await button(page, 'Export').isEnabled()).toBe(voice)
    }
    await expect(page.locator('.take-items button')).toHaveCount(2)
    await button(page, 'Rehearse').click()
    await page.getByRole('checkbox').check()
    await button(page, 'Enable camera').click()
    await expect(page.locator('.count')).toBeVisible()
    await button(page, 'Cancel rehearsal').click()
    await expect(page.locator('.review')).toBeVisible()
    expect(await tracks()).toEqual([])
    await expect(page.locator('.take-items button')).toHaveCount(2)
  } finally {
    await browser.close()
  }
})
