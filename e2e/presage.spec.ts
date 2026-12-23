import { expect, test } from '@playwright/test'
import { getKey } from '../server/settings'
import type { Update } from '../src/tracking/wire'
import { button, openExample } from './helpers'

// Explicitly opt in. This checks the authenticated SDK with licensed file
// inputs. It never requests the operator's camera or microphone.
test('SmartSpectra returns lip motion for both real example clips', async ({ page }) => {
  expect(getKey().length, 'Set PRESAGE_API_KEY in .env.local first').toBeGreaterThan(0)
  const passes: Map<number, number>[] = []
  page.on('websocket', socket => {
    if (!socket.url().endsWith('/api/track')) return
    const openings = new Map<number, number>()
    passes.push(openings)
    socket.on('framereceived', ({ payload }) => {
      const event: Update = JSON.parse(String(payload))
      if (event.type !== 'reading') return
      // A later validation result can retract a reading during native drain.
      if (event.sample) openings.set(event.t, event.sample.open)
      else openings.delete(event.t)
    })
  })
  await openExample(page, false, true)
  await expect(page.locator('.workbar')).toContainText('SmartSpectra')
  expect(passes).toHaveLength(2)
  await button(page, 'Tracking details').click()
  await expect(page.getByRole('dialog')).toContainText('FACE_LANDMARKS')
  for (const [i, openings] of passes.entries()) {
    const counters = page.locator('.counters').nth(i)
    const value = (label: string) => counters.getByText(label, { exact: true }).locator('+ dd')
    await expect(value('Samples on clip clock')).toHaveText(String(openings.size))
    await expect(value('Usable observations')).toHaveText(String(openings.size))
    expect(Number(await value('Matched timestamps').textContent())).toBeGreaterThanOrEqual(openings.size)
    expect(parseInt((await value('Largest mesh').textContent())!)).toBeGreaterThanOrEqual(468)
    expect(openings.size).toBeGreaterThan(10)
    // These two licensed readings both include pronounced mouth motion.
    expect(Math.max(...openings.values()) - Math.min(...openings.values())).toBeGreaterThan(.02)
  }
  console.log('SmartSpectra final usable samples (picture, take):', passes.map(p => p.size))
})
