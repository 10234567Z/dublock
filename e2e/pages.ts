import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { chromium, expect } from '@playwright/test'
import sirv from 'sirv'
import { button } from './helpers.ts'

// Exercise the complete static distribution, including the model, video range
// requests and AAC encoder. Only licensed example files are used.
const live = process.argv.includes('--live')
const server = createServer()
let url = 'https://10234567z.github.io/dublock/'
if (!live) {
  if (!existsSync('dist-pages/dublock/demo/index.html')) throw new Error('Run npm run build:pages first.')
  server.on('request', sirv('dist-pages'))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  server.unref()
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Cannot serve Pages build')
  url = `http://127.0.0.1:${address.port}/dublock/`
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ baseURL: url })
  const failures: string[] = []
  page.on('pageerror', e => failures.push(e.message))
  page.on('request', r => {
    if (r.method() !== 'GET' || (r.url().startsWith('http') && !r.url().startsWith(url))) failures.push(r.url())
  })
  page.on('response', r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`) })
  page.on('websocket', () => failures.push('Unexpected WebSocket'))
  // Fail even if the app handles a rejected device request.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const error = new Error('Unexpected camera or microphone request')
      window.reportError(error)
      throw error
    }
  })
  const partial = await page.request.get('demo/dublock.mp4', { headers: { Range: 'bytes=0-31' } })
  expect(partial.status()).toBe(206)
  expect((await partial.body()).length).toBe(32)
  await page.goto('demo/#pace')
  const film = page.locator('#film')
  await expect(page.locator('.rail [aria-current]')).toContainText('When the pace changes')
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).currentTime), { timeout: 30000 })
    .toBeCloseTo(50.893, 2)
  await film.evaluate(v => { (v as HTMLVideoElement).textTracks[0].mode = 'showing' })
  await expect.poll(() => film.evaluate(v => (v as HTMLVideoElement).textTracks[0].cues?.length)).toBe(39)
  await page.locator('.try').click()
  await expect(button(page, 'Open in studio')).toBeDisabled()
  await page.keyboard.press('Escape')

  const preview = page.locator('.monitor video')
  await button(page, 'Play both').click()
  for (const file of ['raw', 'corrected']) {
    await expect.poll(() => preview.evaluate(node => {
      const video = node as HTMLVideoElement
      return video.videoWidth && video.currentTime > 0 && !video.paused && !video.muted && video.currentSrc
    }), { timeout: 30000 }).toBe(`${url}examples/line/${file}.mp4`)
  }
  await expect(button(page, 'Replay both')).toBeVisible({ timeout: 15000 })
  await expect(preview).toHaveJSProperty('ended', true)

  const consent = page.getByRole('checkbox')
  const filmShot = button(page, 'Film a silent shot')
  await filmShot.click()
  await expect(page.getByRole('dialog')).toContainText('Mic off')
  await expect(button(page, 'Preview camera')).toBeDisabled()
  await consent.check()
  await expect(button(page, 'Preview camera')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(filmShot).toBeFocused()
  await button(page, 'Inspect this edit').click()
  await expect(consent).not.toBeChecked()
  await expect(button(page, 'Open in studio')).toBeDisabled()
  await consent.check()
  await button(page, 'Open in studio').click()
  await expect(page.locator('.studio, [role=alert]')).toBeVisible({ timeout: 65000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.workbar')).toContainText('MediaPipe')
  await expect(page.locator('.review')).toContainText(/2[0246]0 ms earlier/)
  const seek = page.getByLabel('Seek shot')
  const scrub = page.getByLabel('Scrub picture')
  await seek.fill('1120')
  await expect(scrub).toHaveValue('1120')
  await scrub.press('ArrowRight')
  await expect(seek).not.toHaveValue('1120')
  await expect(seek).toHaveValue(await scrub.inputValue())
  await button(page, 'Check closure').click()
  await expect(button(page, 'Focus lips')).toHaveAttribute('aria-pressed', 'true')
  const marker = await seek.inputValue()
  expect(Number(marker)).toBeCloseTo(1367, -2)
  const comparison = page.getByRole('region', { name: 'Lip comparison' })
  for (const [mode, opening] of [['Raw', 'open'], ['Adjusted', 'narrow']] as const) {
    const control = page.getByRole('button', { name: new RegExp(`^${mode}`) })
    if (mode === 'Adjusted') await control.click()
    await expect(control).toHaveAttribute('aria-pressed', 'true')
    await expect(scrub).toHaveValue(marker)
    await expect(page.locator('.picture-video')).toHaveJSProperty('paused', true)
    await expect(comparison.locator('small')).toHaveText(['narrow', opening])
    await expect(page.locator('.cue-reading')).toHaveText([opening, opening])
    const description = `Picture lips narrow. Take lips ${opening}.`
    await expect(comparison.getByRole('img')).toHaveAccessibleName(description)
    await expect(comparison.locator('[aria-live]')).toHaveText(description)
  }
  await button(page, 'Export').click()
  const saved = page.waitForEvent('download')
  await button(page, 'Save MP4').click()
  const file = await (await saved).path()
  execFileSync(process.execPath, ['scripts/check-export.mjs', 'public/examples/line/shot.mp4', file], { stdio: 'inherit' })
  expect(failures).toEqual([])
  console.log(`Verified ${url} · film, captions, Play both, separate consent, tracking, seeking, closure and MP4 export`)
} finally {
  await browser.close()
  if (server.listening) server.close()
}
