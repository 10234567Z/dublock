import { expect, test, type Page } from '@playwright/test'
import { getKey } from '../server/settings'
import { withCamera } from './devices'
import { button } from './helpers'
import { checkPass, observePasses } from './presage'

async function waitForStage(page: Page, selector: string, stage: string, timeout: number) {
  await page.locator(`${selector}, [role=alert]`).first().waitFor({ timeout })
  const alert = page.getByRole('alert')
  if (await alert.isVisible()) {
    // Classify the failure without printing arbitrary browser or SDK messages.
    const message = await alert.innerText()
    const cause = /authentication|access to face|credit|key/i.test(message) ? 'check credentials, FACE_LANDMARKS access and credits'
      : /clear view|lip|mouth|landmark|frame rate/i.test(message) ? 'insufficient tracking or frame rate'
      : /network|connection|reach|timed out/i.test(message) ? 'connection or timeout'
      : 'check the native runtime and browser media support'
    throw new Error(`${stage} failed: ${cause}`)
  }
}

// Two potentially billable sessions. Prerecorded device QA cannot establish
// physical live-camera evidence, even with authenticated landmark responses.
test('SmartSpectra tracks a silent rehearsal with a prerecorded Chromium camera', async ({ baseURL }, info) => {
  expect(!!process.env.FFMPEG?.trim(), 'Set FFMPEG to an FFmpeg executable').toBe(true)
  expect(!!getKey(), 'Configure PRESAGE_API_KEY with FACE_LANDMARKS access').toBe(true)
  await withCamera(baseURL, info, async page => {
    const passes = observePasses(page)
    try {
      await expect(page.locator('.native-ready')).toBeVisible()
      // Upload only the picture. The example picker would also measure the take as a file.
      await page.getByLabel('Choose a shot').setInputFiles('public/examples/line/shot.mp4')
      await expect(button(page, 'SmartSpectra')).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('checkbox').check()
      await button(page, 'Open in studio').click()
      await waitForStage(page, '.studio', 'Picture tracking', 60000)
      expect(passes.length).toBe(1)
      expect(passes[0].summary?.version).toBe('3.5.0')

      await button(page, 'Rehearse').click()
      await page.getByRole('checkbox').check()
      await button(page, 'Enable camera').click()
      await waitForStage(page, '.count', 'Camera setup and face lock', 60000)
      const preview = page.locator('.camera-preview')
      const tracks = await preview.evaluateHandle(el => ((el as HTMLVideoElement).srcObject as MediaStream).getTracks())
      expect(await tracks.evaluate(list => list.map(t => t.kind))).toEqual(['video'])
      // The camera outline requires an in-shot reading. Continue through drain
      // even if it never appears, so late-only results have timing diagnostics.
      const feedback = await page.waitForFunction(() => {
        if (document.querySelector('.review, [role=alert]')) return 'missing'
        const picture = document.querySelector<HTMLVideoElement>('.picture-video')
        const scope = document.querySelector('.scope-view svg')?.getAttribute('aria-label')
        return picture && !picture.paused && /Camera lips (narrow|parted|open)\./.test(scope ?? '') && 'visible'
      }, undefined, { timeout: 30000 })
      await waitForStage(page, '.review', 'Silent performance and drain', 25000)
      expect(await tracks.evaluate(list => list[0].readyState)).toBe('ended')
      await expect(button(page, 'Export')).toBeDisabled()
      expect(passes.length).toBe(2)

      await button(page, 'Tracking details').click()
      await expect(page.getByRole('dialog')).toContainText('SmartSpectra 3.5.0 · FACE_LANDMARKS')
      const picture = await checkPass(page, passes[0], 0)
      expect(passes[0].openings.size).toBeGreaterThan(10)
      await expect(picture('Samples on clip clock')).toHaveText(String(passes[0].openings.size))
      await expect(page.locator('.counters').nth(1)).toContainText('Rehearsal 1 · Camera')
      const camera = await checkPass(page, passes[1], 1)
      const samples = Number(await camera('Samples on clip clock').innerText())
      const [byEnd, total] = (await camera('Received by shot end').innerText()).split(' / ').map(Number)
      const rate = await camera('Shot sample rate').innerText()
      const delay = await camera('Median frame to result').innerText()
      console.log('Prerecorded camera (no physical live evidence):', { samples, byEnd, rate, delay })
      // Usable includes face acquisition and the count-in; clip samples must exclude both.
      expect(samples).toBeGreaterThanOrEqual(5)
      expect(samples).toBeLessThan(passes[1].openings.size)
      expect(total).toBe(samples)
      expect(byEnd).toBeGreaterThan(0)
      expect(byEnd).toBeLessThanOrEqual(samples)
      expect(rate).toMatch(/^\d+\.\d \/ s$/)
      expect(parseFloat(rate)).toBeGreaterThan(0)
      expect(delay).toMatch(/^\d+ ms$/)
      expect(await feedback.jsonValue(), 'No measured camera lips during picture playback').toBe('visible')
    } finally {
      console.log('SmartSpectra passes (picture, prerecorded camera):', passes.map(pass => ({
        accepted: pass.accepted, usable: pass.openings.size, closed: pass.closed, ...pass.summary,
      })))
    }
  })
})
