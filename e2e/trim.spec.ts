import { expect, test } from '@playwright/test'
import { button, fit, openExample } from './helpers'

test('review and export disclose the trims for the active timing', async ({ page }) => {
  await openExample(page)
  const review = page.locator('.review')
  const active = review.locator('.active-timing')
  const checkTrim = async (choice: string, ends: string) => {
    const notice = `Export trims ${ends} of the take.`
    await expect(active).toContainText(choice)
    await expect(review).toContainText(notice)
    await button(page, 'Export').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(choice)
    await expect(dialog).toContainText(notice)
    await page.keyboard.press('Escape')
  }

  await fit(page, 320)
  await checkTrim('Raw · 0 ms', '108 ms from the end')
  await page.getByRole('button', { name: /^Adjusted/ }).click()
  const shift = page.getByLabel('Manual shift')
  const earlier = -Number(await shift.inputValue())
  expect(earlier).toBeGreaterThan(108)
  await checkTrim(`Suggested · −${earlier} ms`, `${earlier} ms from the start`)
  await shift.fill('-10')
  await checkTrim('Manual · −10 ms', '10 ms from the start and 98 ms from the end')
  await fit(page, 931)
  await shift.fill('80')
  await checkTrim('Manual · +80 ms', '188 ms from the end')
  await button(page, 'Raw').click()
  await checkTrim('Raw · 0 ms', '108 ms from the end')
})
