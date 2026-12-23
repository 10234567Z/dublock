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
  await page.getByRole('checkbox').check()
  await button(page, 'Open in studio').click()
  await expect(page.locator('.studio, [role=alert]')).toBeVisible({ timeout: 65000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.workbar')).toContainText('MediaPipe')
  await expect(page.locator('.review')).toContainText(/2[0246]0 ms earlier/)
  await page.getByRole('button', { name: /Adjusted/ }).click()
  await button(page, 'Export').click()
  const saved = page.waitForEvent('download')
  await button(page, 'Save MP4').click()
  const file = await (await saved).path()
  execFileSync(process.execPath, ['scripts/check-export.mjs', 'public/examples/line/shot.mp4', file], { stdio: 'inherit' })
  expect(failures).toEqual([])
  console.log(`Verified ${url} · film, captions, consent, tracking and MP4 export`)
} finally {
  await browser.close()
  if (server.listening) server.close()
}
