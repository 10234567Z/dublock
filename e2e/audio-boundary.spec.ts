import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { button } from './helpers'

test('the WAV excludes audio hidden behind a shorter AAC edit in a filmed take', async ({ page }) => {
  // Change only the presentation metadata in memory. The original samples
  // (including the end of the spoken line) are all still in the source.
  const file = await readFile('public/examples/line/take.mp4')
  const track = file.lastIndexOf('trak')
  const edit = file.indexOf('elst', track)
  expect(file.readUInt32BE(edit + 12)).toBe(2178)
  expect(file.readUInt32BE(edit + 16)).toBe(1024)
  const durationMs = 1400
  file.writeUInt32BE(durationMs, edit + 12)
  file.writeUInt32BE(durationMs, file.indexOf('tkhd', track) + 24)

  await page.goto('./')
  await page.getByLabel('Choose a shot').setInputFiles('public/examples/line/shot.mp4')
  await page.getByRole('checkbox').check()
  await button(page, 'Open in studio').click()
  await button(page, 'Import filmed take').click()
  await page.getByRole('checkbox').check()
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Choose take').click()
  await (await chooser).setFiles({ name: 'edited.mp4', mimeType: 'video/mp4', buffer: file })
  await expect(button(page, 'Raw')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Export').click()
  const save = page.waitForEvent('download')
  await button(page, 'Save WAV').click()
  const wav = await readFile(await (await save).path())
  expect(wav.readUInt32LE(24)).toBe(44100)
  const cut = 44 + durationMs * 44100 / 1000 * 2
  expect(wav.subarray(cut - 4410, cut).some(Boolean)).toBe(true)
  expect(wav.length).toBeGreaterThan(cut + 44100)
  expect(wav.subarray(cut).some(Boolean)).toBe(false)
})
