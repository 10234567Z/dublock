import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { Input, BlobSource, MP4, EncodedPacketSink } from 'mediabunny'
import { button, fit, openExample } from './helpers'

test('local server does not expose private files or accept a different host', async ({ request }) => {
  expect(await (await request.get('/api/status')).json()).toEqual({ configured: false })
  expect((await request.get('/', { headers: { host: 'unrecognized.test' } })).status()).toBe(403)
  expect((await request.post('/api/status')).status()).toBe(403)
  for (const path of ['/.env.local', '/.env.example', '/.local/', '/server/index.ts', '/package.json']) {
    expect((await request.get(path)).status()).toBe(404)
  }
})

test('home, consent and privacy fit on a phone; preview is a real seekable movie', async ({ page }) => {
  await page.goto('./')
  for (const w of [320, 390, 768, 1024, 1440]) await fit(page, w)
  await button(page, 'Raw take').click()
  await expect.poll(() => page.locator('.monitor video').evaluate(node => (node as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
  await button(page, 'Privacy').click()
  await expect(page.getByRole('dialog')).toContainText('telemetry')
  await expect(page.locator('.monitor video')).toHaveJSProperty('paused', true)
  await page.keyboard.press('Escape')
  await button(page, 'Try an example').click()
  await fit(page, 320)
  await expect(page.getByRole('link', { name: 'usage and performance metrics' }))
    .toHaveAttribute('href', 'https://ai.google.dev/edge/mediapipe/solutions/privacy')
  await expect(button(page, 'Open in studio')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

async function inspect(path: string) {
  const data = await readFile(path)
  const input = new Input({ source: new BlobSource(new Blob([new Uint8Array(data)])), formats: [MP4] })
  try {
    const track = await input.getPrimaryVideoTrack()
    const packets = []
    for await (const packet of new EncodedPacketSink(track!).packets()) packets.push(packet.data)
    return { audio: await Promise.all((await input.getAudioTracks()).map(t => t.getCodec())), packets }
  } finally { input.dispose() }
}

test('analyze two separate readings, inspect motion and export the same picture with new audio', async ({ page }, info) => {
  const outbound: string[] = []
  page.on('request', req => {
    if (req.method() !== 'GET' || !['127.0.0.1', ''].includes(new URL(req.url()).hostname)) outbound.push(req.method())
  })
  await openExample(page)
  await expect(page.locator('.workbar')).toContainText('MediaPipe')
  await button(page, 'Tracking details').click()
  await expect(page.getByRole('dialog')).toContainText('local SmartSpectra SDK is inactive')
  await expect(page.locator('.counters').first().locator('dd').last()).toHaveText('58')
  await expect(page.locator('.counters').last().locator('dd').last()).toHaveText('61')
  await page.keyboard.press('Escape')
  await expect(page.locator('.review')).toContainText('Timing match')
  await expect(page.locator('.review')).toContainText(/2[0246]0 ms earlier/)
  await expect(button(page, 'Raw')).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Seek shot').fill('1120')
  await button(page, 'Focus lips').click()
  await expect(page.locator('.on-picture path')).toHaveCount(2)
  const before = await page.locator('.on-picture path').last().getAttribute('d')
  await page.getByRole('button', { name: /Adjusted/ }).click()
  expect(await page.locator('.on-picture path').last().getAttribute('d')).not.toEqual(before)
  await expect(page.getByLabel('Manual shift')).toHaveValue(/-2[0246]0/)
  await button(page, 'Move 10 milliseconds later').click()
  await expect(page.getByLabel('Manual shift')).toHaveValue(/-2[135]0|-190/)
  await button(page, 'Raw').click()
  await expect(page.getByLabel('Manual shift')).toHaveValue('0')
  await page.getByRole('button', { name: /Reset/ }).click()
  await page.getByLabel('Line', { exact: true }).fill('Open the damper.')
  await expect(page.locator('.script-cue')).toBeVisible()
  for (const w of [320, 390, 568, 740, 768, 1100, 1366]) await fit(page, w)
  await button(page, 'Back to start').click()
  await button(page, 'Play').click()
  await expect(page.getByLabel('Scrub picture')).not.toHaveValue('0')
  await expect(page.getByLabel('Scrub picture')).toHaveValue('2071')
  await button(page, 'Export').click()
  const download = page.waitForEvent('download')
  await button(page, 'Save MP4').click()
  const file = await download
  const path = info.outputPath('take.mp4')
  await file.saveAs(path)
  const original = await inspect('public/examples/line/shot.mp4')
  const replacement = await inspect(path)
  expect(original.audio).toEqual([])
  expect(replacement.audio).toEqual(['aac'])
  expect(replacement.packets).toHaveLength(58)
  expect(replacement.packets).toEqual(original.packets)
  await button(page, 'Export').click()
  const next = page.waitForEvent('download')
  await button(page, 'Save WAV').click()
  const samples = await readFile(await (await next).path())
  expect(samples.subarray(0, 4).toString()).toBe('RIFF')
  expect(samples.readUInt32LE(40)).toBe(Math.round(2.071 * 44100) * 2)
  await button(page, 'Delete take 1').click()
  await button(page, 'Delete take').click()
  await expect(button(page, 'Export')).toBeDisabled()
  await button(page, 'End session').last().click()
  await button(page, 'Clear session').click()
  await expect(page.locator('.studio')).toHaveCount(0)
  expect(outbound).toEqual([])
})

test('a pace change needs review and leaves timing untouched', async ({ page }) => {
  await openExample(page, true)
  await expect(page.locator('.review')).toContainText('Review by ear')
  await expect(page.locator('.review')).toContainText('pace changes')
  await expect(page.getByLabel('Manual shift')).toHaveValue('0')
  await expect(page.locator('.window-grid button')).toHaveCount(4)
  await page.locator('.window-grid button').nth(1).click()
  await expect(page.getByLabel('Seek shot')).toHaveValue('980')
})

test('file import, cancellation, permission denial, retry and multiple takes', async ({ page }) => {
  await page.goto('./')
  const input = page.getByLabel('Choose a shot')
  const consent = async () => {
    await page.getByRole('checkbox').check()
    await button(page, 'Open in studio').click()
  }
  await input.setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('broken') })
  await consent()
  await expect(page.getByRole('alert')).toBeVisible()
  await button(page, 'Dismiss').click()
  await input.setInputFiles('public/examples/line/shot.mp4')
  await consent()
  await button(page, 'Cancel').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await input.setInputFiles('public/examples/line/shot.mp4')
  await consent()
  await button(page, 'Rehearse').click()
  await page.getByRole('checkbox').check()
  await button(page, 'Enable camera').click()
  await expect(page.getByRole('alert')).toContainText(/camera/i)
  await button(page, 'Dismiss').click()
  for (const path of ['shot', 'take', 'take']) {
    await button(page, 'Import filmed take').click()
    await page.getByRole('checkbox').check()
    const request = page.waitForEvent('filechooser')
    await button(page, 'Choose take').click()
    await (await request).setFiles(`public/examples/line/${path}.mp4`)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (path === 'shot') await expect(page.getByRole('alert')).toContainText('no audio')
  }
  await expect(page.locator('.take-items button')).toHaveCount(2)
  await page.locator('.take-items button').first().click()
  await expect(page.locator('.take-items button').first()).toHaveAttribute('aria-pressed', 'true')
})
