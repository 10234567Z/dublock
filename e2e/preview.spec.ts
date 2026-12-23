import { expect, test, type Page } from '@playwright/test'
import { button, fit } from './helpers'

async function playing(page: Page, mode: 'raw' | 'corrected') {
  await page.waitForFunction(mode => {
    const video = document.querySelector<HTMLVideoElement>('.monitor video')!
    return video.currentSrc.endsWith(`/examples/line/${mode}.mp4`) &&
      video.currentTime > .1 && video.videoWidth > 0 && !video.paused && !video.muted
  }, mode)
}

test('Play both runs the two exports once in order, then replays from raw', async ({ page }) => {
  await page.goto('./')
  const video = page.locator('.monitor video')
  await expect(video).toHaveJSProperty('paused', true)
  await expect(video).toHaveJSProperty('currentSrc', '')
  await video.evaluate(node => {
    const el = node as HTMLVideoElement
    const finished: string[] = []
    el.addEventListener('ended', () => {
      finished.push(new URL(el.currentSrc).pathname.split('/').at(-1)!)
      el.dataset.finished = finished.join(',')
    })
  })
  await button(page, 'Play both').press('Enter')
  await playing(page, 'raw')
  await expect(page.locator('.monitor-label')).toHaveText('1/2 Raw take · Voice late')
  await expect(page.locator('.example-sub')).toHaveText('Open the damper.')
  await playing(page, 'corrected')
  await expect(page.locator('.monitor-label')).toHaveText('2/2 Adjusted −240 ms')
  await expect(button(page, 'Replay both')).toBeVisible()
  await expect(video).toHaveAttribute('data-finished', 'raw.mp4,corrected.mp4')
  await expect(video).toHaveJSProperty('ended', true)
  await button(page, 'Replay both').click()
  await playing(page, 'raw')
})

test('comparison pauses, resumes and stops for dialogs and page exit', async ({ page }) => {
  await page.goto('./')
  const video = page.locator('.monitor video')
  await page.locator('.monitor').click()
  await playing(page, 'raw')
  await button(page, 'Pause comparison').click()
  await expect(video).toHaveJSProperty('paused', true)
  const time = await video.evaluate(node => (node as HTMLVideoElement).currentTime)
  for (const width of [320, 366, 390, 590, 768, 880, 881, 1024, 1440]) await fit(page, width)
  await expect(video).toHaveJSProperty('currentTime', time)
  await button(page, 'Resume both').click()
  await playing(page, 'corrected')
  await button(page, 'Inspect this edit').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(video).toHaveJSProperty('paused', true)
  await page.keyboard.press('Escape')
  await button(page, 'Resume both').click()
  await playing(page, 'corrected')
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  await expect(video).toHaveJSProperty('paused', true)
})

test('selecting a take cancels the sequence, even when reselecting raw', async ({ page }) => {
  await page.goto('./')
  await button(page, 'Play both').click()
  await playing(page, 'raw')
  await button(page, 'Raw take').click()
  await expect(button(page, 'Replay raw take')).toBeVisible()
  await expect(page.locator('.monitor video')).toHaveJSProperty('ended', true)
  await button(page, 'Play both').click()
  await playing(page, 'raw')
  await button(page, 'Adjusted −240 ms').click()
  await playing(page, 'corrected')
  await expect(button(page, 'Play both')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a failed second export offers a fresh comparison', async ({ page }) => {
  await page.route('**/line/corrected.mp4', route => route.abort())
  await page.goto('./')
  await button(page, 'Play both').click()
  await expect(page.getByRole('alert')).toContainText('Could not play')
  await button(page, 'Play both').click()
  await playing(page, 'raw')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
