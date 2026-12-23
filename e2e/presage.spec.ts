import { expect, test } from '@playwright/test'
import { getKey } from '../server/settings'
import { button, openExample } from './helpers'

// Explicitly opt in. This checks the authenticated SDK with licensed file
// inputs. It never requests the operator's camera or microphone.
test('SmartSpectra returns lip motion for both real example clips', async ({ page }) => {
  expect(getKey().length, 'Set PRESAGE_API_KEY in .env.local first').toBeGreaterThan(0)
  const samples: number[] = []
  page.on('websocket', socket => {
    if (!socket.url().endsWith('/api/track')) return
    const i = samples.push(0) - 1
    socket.on('framereceived', ({ payload }) => {
      const event = JSON.parse(String(payload))
      if (event.type === 'reading' && event.sample) samples[i]++
    })
  })
  await openExample(page, false, true)
  await expect(page.locator('.workbar')).toContainText('SmartSpectra')
  expect(samples).toHaveLength(2)
  for (const n of samples) expect(n).toBeGreaterThan(10)
  await button(page, 'Tracking details').click()
  await expect(page.getByRole('dialog')).toContainText('FACE_LANDMARKS')
  await expect(page.getByText('Matched timestamps')).toHaveCount(2)
  console.log('SmartSpectra stable samples (picture, take):', samples)
})
