import { expect, test } from '@playwright/test'
import { readFile, stat } from 'node:fs/promises'
import { button, fit } from './helpers'

test('a standalone film, chapter links, native English captions and downloads', async ({ page, context }) => {
  const reqs: string[] = []
  page.on('request', request => reqs.push(new URL(request.url()).pathname))
  await page.goto('./demo')
  await expect(page).toHaveURL(/\/demo\/$/)
  const film = page.locator('#film')
  const active = page.locator('.rail [aria-current=step]')
  await expect(button(page, 'Play demo')).toBeVisible()
  for (const w of [320, 390, 768, 1024, 1440]) await fit(page, w)
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).duration)).toBeCloseTo(94.5, 1)
  await expect(active).toContainText('The silent shot')
  await button(page, 'Play demo').click()
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(.1)
  await page.locator('.rail a[href="#edit"]').click()
  await expect(page).toHaveURL(/\/demo\/#edit$/)
  await expect(active).toContainText('Move the voice')
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(36.3)
  await film.evaluate(node => {
    const v = node as HTMLVideoElement
    v.pause()
    v.textTracks[0].mode = 'showing'
    v.currentTime = 43.2
  })
  await expect.poll(() => film.evaluate(node => {
    const track = (node as HTMLVideoElement).textTracks[0]
    return (track.activeCues?.[0] as VTTCue)?.text
  })).toContain('two hundred and forty milliseconds')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await button(page, 'Copy chapter link').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('#transcript summary').click()
  await page.locator('#transcript [href="#export"]').press('Enter')
  await expect(active).toContainText('Check the export')
  await expect(film).toBeFocused()
  await expect(film).toBeInViewport({ ratio: .99 })
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(73.25)
  await page.reload()
  await expect(active).toContainText('Check the export')
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeCloseTo(73.25, 2)
  expect(await film.evaluate(v => (v as HTMLVideoElement).paused)).toBe(true)
  for (const [link, path] of [['Download video (MP4)', 'dublock.mp4'], ['Download English captions (SRT)', 'dublock.en.srt']]) {
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: link, exact: true }).click()
    const saved = await (await download).path()
    expect((await stat(saved)).size).toBe((await stat(`public/demo/${path}`)).size)
    if (path.endsWith('.srt')) expect(await readFile(saved, 'utf8')).toContain('Open the damper.')
  }
  expect(reqs.some(path => /\/api\/|\.wasm$|\.task$|\/examples\//.test(path))).toBe(false)
  await page.getByRole('link', { name: 'Try this edit' }).click()
  await expect(page.getByRole('dialog')).toContainText('One short line')
  await expect(button(page, 'Open in studio')).toBeDisabled()
  expect(reqs.some(path => /\/examples\//.test(path))).toBe(false)
})

test('a failed video still offers the transcript, downloads and an in-page retry', async ({ page }) => {
  await page.route('**/demo/dublock.mp4', route => route.abort())
  await page.goto('./demo/#freeze')
  await expect(page.getByRole('alert')).toContainText('Playback failed')
  await expect(page.getByRole('link', { name: 'Download video (MP4)' })).toBeVisible()
  await page.locator('#transcript summary').click()
  await expect(page.getByText(/I checked all fifty-eight frames/)).toBeVisible()
  await page.unroute('**/demo/dublock.mp4')
  await button(page, 'Retry').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect.poll(() => page.locator('#film').evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(21.6)
})

test('the video, transcript and sources are available with JavaScript disabled', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL })
  try {
    await page.goto('./demo/')
    await expect(page.locator('#film[controls]')).toBeVisible()
    await page.locator('#transcript summary').click()
    await expect(page.getByText(/I checked all fifty-eight frames/)).toBeVisible()
    await page.getByText('Source clips & credits').click()
    await expect(page.getByRole('link', { name: 'second reading', exact: true })).toBeVisible()
  } finally { await page.close() }
})
