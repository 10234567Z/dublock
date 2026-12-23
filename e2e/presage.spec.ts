import { expect, test } from '@playwright/test'
import { getKey } from '../server/settings'
import { button, openExample } from './helpers'
import { checkPass, observePasses } from './presage'

// Explicitly opt in. This checks the authenticated SDK with licensed file
// inputs. It never requests the operator's camera or microphone.
test('SmartSpectra returns lip motion for both real example clips', async ({ page }) => {
  expect(getKey().length, 'Set PRESAGE_API_KEY in .env.local first').toBeGreaterThan(0)
  const passes = observePasses(page)
  await openExample(page, false, true)
  await expect(page.locator('.workbar')).toContainText('SmartSpectra')
  expect(passes.length).toBe(2)
  await button(page, 'Tracking details').click()
  await expect(page.getByRole('dialog')).toContainText('FACE_LANDMARKS')
  for (const [i, pass] of passes.entries()) {
    const { openings } = pass
    const value = await checkPass(page, pass, i)
    await expect(value('Samples on clip clock')).toHaveText(String(openings.size))
    expect(openings.size).toBeGreaterThan(10)
    // These two licensed readings both include pronounced mouth motion.
    expect(Math.max(...openings.values()) - Math.min(...openings.values())).toBeGreaterThan(.02)
  }
  console.log('SmartSpectra final usable samples (picture, take):', passes.map(p => p.openings.size))
})
