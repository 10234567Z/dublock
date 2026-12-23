import { expect, test } from '@playwright/test'
import { button, openExample } from './helpers'

test('Escape and Close return focus to the dialog opener', async ({ page }) => {
  await page.goto('./')
  const guide = button(page, 'Guide')
  await guide.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Ctrl+Enter')
  await page.keyboard.press('Escape')
  await expect(guide).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Privacy')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Close')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Privacy')).toBeFocused()
})

test('canceling analysis returns focus through the consent and progress dialogs', async ({ page }) => {
  await page.goto('./')
  const example = button(page, 'Try an example')
  await example.press('Enter')
  await page.getByRole('checkbox').press('Space')
  await button(page, 'Open in studio').press('Enter')
  await expect(page.getByRole('progressbar')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(example).toBeFocused()
})

test('a stalled local preview restarts picture and voice together or stops after one retry', async ({ page }) => {
  await openExample(page)
  const picture = page.locator('.picture-video')
  await page.evaluate(() => {
    const original = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const video = document.querySelector<HTMLVideoElement>('.picture-video')!
      video.dataset.audioPosition = String(args[1])
      return Reflect.apply(original, this, args)
    }
  })
  await button(page, 'Play').click()
  await expect.poll(() => picture.evaluate(el => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(.12)
  const stopped = await picture.evaluate(el => {
    const video = el as HTMLVideoElement
    // Freeze the browser clock until the player seeks to re-prime the decoder.
    video.playbackRate = 0
    delete video.dataset.audioPosition
    video.addEventListener('seeking', () => { video.playbackRate = 1 }, { once: true })
    return video.currentTime
  })
  await expect.poll(() => picture.evaluate(el => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(stopped + .15)
  const offset = Number(await picture.getAttribute('data-audio-position'))
  expect(offset).toBeGreaterThanOrEqual(stopped - .002)
  expect(offset).toBeLessThan(stopped + .1)
  await button(page, 'Pause').click()
  const time = await picture.evaluate(el => (el as HTMLVideoElement).currentTime)
  expect(Number(await page.getByLabel('Seek shot').inputValue())).toBe(Math.round(time * 1000))

  // A persistent stall must leave the controls usable and the voice stopped.
  await picture.evaluate(el => { (el as HTMLVideoElement).playbackRate = 0 })
  await button(page, 'Play').click()
  await expect(page.getByRole('alert')).toContainText('Picture playback stalled')
  await expect(picture).toHaveJSProperty('paused', true)
  await expect(button(page, 'Play')).toBeVisible()
})

test('studio keyboard playback respects editing, dialogs and session boundaries', async ({ page }) => {
  await openExample(page)
  const scrub = page.getByLabel('Scrub picture')
  await expect(page.locator('.studio')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(scrub).toHaveValue('36')
  await expect(scrub).toHaveAttribute('aria-valuetext', 'Frame 2 of 58, 0.036 seconds')
  await button(page, 'Next frame').press('Enter')
  await expect(scrub).toHaveValue('72')
  await button(page, 'Previous frame').press('Enter')
  await expect(scrub).toHaveValue('36')
  for (const slider of [scrub, page.getByLabel('Seek shot')]) {
    await slider.press('Home')
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue('36')
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue('72')
    await expect(slider).toHaveAttribute('aria-valuetext', /Frame 3 of 58/)
    await slider.press('ArrowLeft')
    await expect(slider).toHaveValue('36')
  }
  await page.locator('.studio').focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Pause')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(button(page, 'Play')).toBeVisible()

  const adjusted = page.getByRole('button', { name: /^Adjusted/ })
  await adjusted.press('Space')
  await expect(adjusted).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Play')).toHaveAttribute('aria-keyshortcuts', 'Control+Enter')
  await page.keyboard.press('Control+Enter')
  await expect(button(page, 'Pause')).toBeVisible()
  await expect(adjusted).toBeFocused()
  const transport = page.locator('.round-play')
  await expect.poll(() => page.locator('.picture-video').evaluate(el => (el as HTMLVideoElement).paused)).toBe(false)
  // Rapid pause/restart can queue both browser events before the next paint.
  await transport.evaluate(el => {
    const control = el as HTMLButtonElement
    control.click()
    control.click()
  })
  await expect.poll(() => page.locator('.picture-video').evaluate(el => {
    const v = el as HTMLVideoElement
    return !v.paused && v.currentTime > .2
  })).toBe(true)
  await page.keyboard.press('Control+Enter')
  const shift = page.getByLabel('Manual shift')
  const before = Number(await shift.inputValue())
  await shift.press('ArrowRight')
  await expect(shift).toHaveValue(String(before + 10))
  await page.getByRole('button', { name: /^Reset/ }).press('Enter')
  await expect(shift).toBeFocused()
  await expect(shift).toHaveValue(String(before))
  await shift.fill('790')
  await button(page, 'Move 10 milliseconds later').press('Enter')
  await expect(shift).toHaveValue('800')
  await expect(shift).toBeFocused()
  await page.getByRole('button', { name: /^Reset/ }).press('Enter')
  await shift.press('Control+Enter')
  await expect(button(page, 'Pause')).toBeVisible()
  await shift.press('Control+Enter')
  await expect(button(page, 'Play')).toBeVisible()

  const line = page.getByLabel('Line', { exact: true })
  await line.pressSequentially('k k')
  await line.press('Control+Enter')
  await expect(line).toHaveValue('k k')
  await expect(button(page, 'Play')).toBeVisible()
  // Reading the guide and film must never navigate away from an unsaved edit.
  await button(page, 'Guide').press('Enter')
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Watch the demo' }).press('Enter')
  const film = await popup
  await expect(film.locator('#film')).toBeVisible()
  await film.close()
  await page.keyboard.press('Escape')
  await expect(line).toHaveValue('k k')
  await button(page, 'Clear cue').press('Enter')
  await expect(line).toBeFocused()
  await expect(line).toHaveValue('')
  await page.setViewportSize({ width: 320, height: 568 })
  await button(page, 'Focus lips').focus()
  await page.keyboard.press('Tab')
  await expect(line).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Raw')).toBeFocused()
  await expect(page.locator('.picture')).toBeInViewport({ ratio: .99 })
  await expect(button(page, 'Raw')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Tab')
  await expect(adjusted).toBeFocused()
  await expect(page.locator('.picture')).toBeInViewport({ ratio: .99 })
  await page.setViewportSize({ width: 1366, height: 850 })
  const record = button(page, 'Record take')
  await record.press('Enter')
  await expect(button(page, 'Enable camera & mic')).toBeDisabled()
  await page.getByRole('checkbox').press('Control+Enter')
  await page.keyboard.press('Escape')
  await expect(record).toBeFocused()
  await expect(button(page, 'Play')).toBeVisible()
  await button(page, 'Delete take 1').press('Enter')
  await button(page, 'Delete take').press('Enter')
  await expect(page.locator('.studio')).toBeFocused()
  const exit = button(page, 'End session').last()
  const picture = await page.locator('.picture-video').evaluateHandle(el => el as HTMLVideoElement)
  await exit.press('Enter')
  await page.keyboard.press('Escape')
  await expect(exit).toBeFocused()
  await page.keyboard.press('Enter')
  await button(page, 'Clear session').press('Enter')
  await expect(button(page, 'Open a shot')).toBeFocused()
  expect(await picture.evaluate(v => [v.readyState, v.paused, v.hasAttribute('src')])).toEqual([0, true, false])
})
