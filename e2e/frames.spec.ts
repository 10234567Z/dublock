import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { button } from './helpers'

test('at 29.97 fps seek and step select the intended decoded image at a millisecond boundary', async ({ page }, info) => {
  const ffmpeg = process.env.FFMPEG
  test.skip(!ffmpeg, 'Set FFMPEG for the fractional-rate picture test.')
  const path = info.outputPath('fractional.mp4')
  execFileSync(ffmpeg!, ['-v', 'error', '-y', '-i', 'public/examples/line/shot.mp4',
    '-vf', 'fps=30000/1001', '-c:v', 'libx264', '-bf', '3', '-an', path])
  await page.goto('./')
  await page.getByLabel('Choose a shot').setInputFiles(path)
  await page.getByRole('checkbox').check()
  await button(page, 'Open in studio').click()
  const video = page.locator('.picture-video')
  await expect(video).toBeVisible()
  // currentTime can reflect the requested position even when the previous
  // frame is still presented. Inspect presentation timestamps instead.
  await video.evaluate(el => {
    const v = el as HTMLVideoElement
    v.requestVideoFrameCallback(function frame(_, { mediaTime }) {
      v.dataset.presented = mediaTime.toFixed(6)
      v.requestVideoFrameCallback(frame)
    })
  })
  await page.getByLabel('Scrub picture').fill('1001')
  await expect(video).toHaveAttribute('data-presented', '1.001000')
  await button(page, 'Previous frame').click()
  await expect(video).toHaveAttribute('data-presented', '0.967633')
  await button(page, 'Next frame').click()
  await expect(video).toHaveAttribute('data-presented', '1.001000')
  await page.getByLabel('Seek shot').fill('2002')
  await expect(video).toHaveAttribute('data-presented', '2.002000')
})
