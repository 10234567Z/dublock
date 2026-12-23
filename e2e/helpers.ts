import { expect, type Page } from '@playwright/test'

export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

export async function openExample(page: Page, pace = false, native = false) {
  await page.goto('./')
  if (native) await expect(page.locator('.native-ready')).toBeVisible()
  await button(page, 'Try an example').click()
  if (pace) await page.getByRole('button', { name: /A change of pace/ }).click()
  const begin = button(page, 'Open in studio')
  await expect(begin).toBeDisabled()
  if (native) await expect(button(page, 'SmartSpectra')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('checkbox').check()
  await begin.click()
  await expect(page.locator('.studio, [role=alert]')).toBeVisible({ timeout: 65000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.review')).toBeVisible()
}

export async function fit(page: Page, width: number) {
  await page.setViewportSize({ width, height: width < 500 ? 780 : 880 })
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  expect(await page.locator('button:visible').evaluateAll(buttons => buttons
    .filter(b => b.clientWidth && b.scrollWidth > b.clientWidth + 3)
    .map(b => b.textContent))).toEqual([])
}
