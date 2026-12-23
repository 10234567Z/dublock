import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { button } from './helpers'
import { withCamera } from './devices'

async function withDevices(baseURL: string | undefined, info: TestInfo, run: (page: Page) => Promise<void>) {
  return withCamera(baseURL, info, async page => {
    await page.getByLabel('Choose a shot').setInputFiles('public/examples/line/shot.mp4')
    await page.getByRole('checkbox').check()
    await button(page, 'Open in studio').click()
    await button(page, 'Record take').waitFor()
    await run(page)
  })
}

test('camera and mic lifecycle with prerecorded device inputs', async ({ baseURL }, info) => {
  await withDevices(baseURL, info, async page => {
    const tracks = () => page.locator('.camera-preview').evaluate(el => {
      const stream = (el as HTMLVideoElement).srcObject as MediaStream | null
      return stream?.getTracks().map(t => t.kind).sort() ?? []
    })
    for (const voice of [false, true]) {
      await page.setViewportSize(voice ? { width: 1366, height: 850 } : { width: 320, height: 568 })
      await button(page, voice ? 'Record take' : 'Rehearse').click()
      const enable = button(page, voice ? 'Enable camera & mic' : 'Enable camera')
      await expect(enable).toBeDisabled()
      expect(await tracks()).toEqual([])
      await page.getByRole('checkbox').check()
      await enable.click()
      await expect(page.locator('.count')).toBeVisible()
      await expect(page.locator('.camera-preview')).toBeInViewport({ ratio: 1 })
      await expect(button(page, 'Stop capture')).toBeInViewport({ ratio: 1 })
      expect(await tracks()).toEqual(voice ? ['audio', 'video'] : ['video'])
      await expect(page.locator('.on-picture path')).toHaveCount(2)
      await expect(page.locator('.review')).toBeVisible()
      expect(await tracks()).toEqual([])
      expect(await button(page, 'Export').isEnabled()).toBe(voice)
      if (!voice) {
        await expect(page.locator('.review')).toContainText('Silent rehearsal')
        await expect(page.locator('.corner')).toContainText('Rehearsal 1')
        await expect(page.locator('.workspace')).not.toContainText(/by ear|listen/i)
      }
      await button(page, 'Tracking details').click()
      if (!voice) await expect(page.getByRole('dialog')).not.toContainText(/by ear|listen/i)
      const counters = page.locator('.counters').last()
      await expect(counters).toContainText('Shot sample rate')
      await expect(counters).toContainText(/Median frame to result\d+ ms/)
      const amount = async (label: string) => Number(await counters.getByText(label, { exact: true }).locator('+ dd').textContent())
      const sent = await amount('Frames submitted')
      expect(await amount('Camera callbacks')).toBe(sent + await amount('Skipped for spacing') + await amount('Skipped while busy'))
      expect(await amount('Skipped while busy')).toBeGreaterThanOrEqual(0)
      const count = Number(await counters.locator('dd').last().textContent())
      expect(count).toBeGreaterThan(5)
      const received = await counters.getByText('Received by shot end').locator('+ dd').textContent()
      const [byEnd, total] = received!.split(' / ').map(Number)
      expect(total).toBe(count)
      expect(byEnd).toBeGreaterThan(0)
      expect(byEnd).toBeLessThanOrEqual(count)
      expect(count).toBeLessThan(sent)
      await page.keyboard.press('Escape')
    }
    await expect(page.locator('.take-items button')).toHaveCount(2)
    await button(page, 'Rehearse').click()
    await page.getByRole('checkbox').check()
    await button(page, 'Enable camera').click()
    await expect(page.locator('.count')).toBeVisible()
    await button(page, 'Cancel rehearsal').click()
    await expect(page.locator('.review')).toBeVisible()
    expect(await tracks()).toEqual([])
    await expect(page.locator('.take-items button')).toHaveCount(2)
  })
})

test('losing the face resets the countdown; setup readings cannot fill a blank performance', async ({ baseURL }, info) => {
  await withDevices(baseURL, info, async page => {
    const start = async (voice = false) => {
      await button(page, voice ? 'Record take' : 'Rehearse').click()
      await page.getByRole('checkbox').check()
      await button(page, voice ? 'Enable camera & mic' : 'Enable camera').click()
      await expect(page.locator('.count')).toBeVisible()
      return page.locator('.camera-preview').evaluateHandle(el =>
        ((el as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0])
    }
    // Disabling a live track produces black frames through the browser's
    // real media pipeline. The detector still runs on every delivered frame.
    const camera = await start()
    await camera.evaluate(track => { track.enabled = false })
    await expect(page.locator('.live-hint')).toContainText('unmeasured')
    await expect(page.locator('.count')).toHaveCount(0)
    await camera.evaluate(track => { track.enabled = true })
    await expect(page.locator('.count')).toHaveText('3')
    await page.keyboard.press('Escape')
    await expect(button(page, 'Rehearse')).toBeVisible()
    expect(await camera.evaluate(track => track.readyState)).toBe('ended')
    for (const voice of [false, true]) {
      const track = await start(voice)
      await track.evaluate(video => document.querySelector('.picture-video')!.addEventListener('playing', () => {
        video.enabled = false
      }, { once: true }))
      await expect(page.locator('.on-air')).toContainText('Match the orange line')
      if (voice) {
        await expect(page.locator('.review')).toContainText('Unmeasured')
        await expect(button(page, 'Export')).toBeEnabled()
        await expect(page.getByLabel('Manual shift')).toHaveValue('0')
      } else {
        await expect(page.getByRole('alert')).toContainText('Too few lip readings')
        await expect(page.locator('.take-items button')).toHaveCount(0)
        await button(page, 'Dismiss').click()
      }
      expect(await track.evaluate(video => video.readyState)).toBe('ended')
    }
  })
})

test('interrupted captures release both devices and allow another take', async ({ baseURL }, info) => {
  await withDevices(baseURL, info, async page => {
    const camera = page.locator('.camera-preview')
    const picture = page.locator('.picture-video')
    const start = async () => {
      await button(page, 'Record take').click()
      await page.getByRole('checkbox').check()
      await button(page, 'Enable camera & mic').click()
      await expect.poll(() => camera.evaluate(el => !!(el as HTMLVideoElement).srcObject)).toBe(true)
      return camera.evaluateHandle(el => ((el as HTMLVideoElement).srcObject as MediaStream).getTracks())
    }
    const released = async (tracks: Awaited<ReturnType<typeof start>>) => {
      await expect(button(page, 'Record take')).toBeVisible({ timeout: 1200 })
      expect(await tracks.evaluate(list => list.map(t => t.readyState))).toEqual(['ended', 'ended'])
      await expect(page.locator('.take-items button')).toHaveCount(0)
    }

    // Hold the first module load open, then reject it after cancellation.
    const fail = await page.evaluateHandle(() => {
      const load = Worklet.prototype.addModule
      const pending = Promise.withResolvers<void>()
      Worklet.prototype.addModule = () => {
        Worklet.prototype.addModule = load
        document.body.dataset.loadingMic = 'yes'
        return pending.promise
      }
      return pending.reject
    })
    const setup = await start()
    await expect(page.locator('body')).toHaveAttribute('data-loading-mic', 'yes')
    await button(page, 'Cancel take').click()
    await released(setup)
    await fail.evaluate(reject => reject(new Error('Late module error')))

    const context = await page.evaluateHandle(() => {
      const create = AudioContext.prototype.createMediaStreamSource
      let audio: AudioContext
      AudioContext.prototype.createMediaStreamSource = function (stream) {
        AudioContext.prototype.createMediaStreamSource = create
        audio = this
        return create.call(this, stream)
      }
      return () => audio
    })
    for (const failure of ['mic', 'pause', 'end', 'stall', 'brief stall']) {
      const tracks = await start()
      await expect(page.locator('.on-air')).toContainText('Match the orange line')
      if (failure === 'mic') await context.evaluate(get => get().suspend())
      else await picture.evaluate((node, action) => {
        const video = node as HTMLVideoElement
        if (action === 'pause') video.pause()
        if (action === 'end') video.currentTime = video.duration
        if (action === 'stall' || action === 'brief stall') video.playbackRate = 0
        // A transient stall followed by catch-up can look healthy at shot end
        // even though voice samples during the stall belong to a later frame.
        if (action === 'brief stall') setTimeout(() => {
          video.playbackRate = 2
          setTimeout(() => { video.playbackRate = 1 }, 140)
        }, 140)
      }, failure)
      await expect(page.getByRole('alert')).toContainText(failure === 'mic' ? /microphone.*interrupted/i : /picture/i,
        { timeout: 1500 })
      await released(tracks)
      await picture.evaluate(el => { (el as HTMLVideoElement).playbackRate = 1 })
    }

    // Simulate a worklet that never acknowledges stop.
    await page.evaluate(() => {
      const send = MessagePort.prototype.postMessage
      MessagePort.prototype.postMessage = function (message, options) {
        if (message === 'stop') {
          MessagePort.prototype.postMessage = send
          return
        }
        Reflect.apply(send, this, [message, options])
      }
    })
    const stopping = await start()
    await expect(page.locator('.live-hint')).toContainText('Checking the take')
    await button(page, 'Cancel take').click()
    await released(stopping)
    await start()
    await expect(page.locator('.take-items button')).toHaveCount(1)
    await expect(button(page, 'Export')).toBeEnabled()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})
