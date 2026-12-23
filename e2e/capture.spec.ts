import { execFileSync } from 'node:child_process'
import { chromium, expect, test, type Page, type TestInfo } from '@playwright/test'
import { button } from './helpers'

// Browser plumbing only. These are real recordings sent through Chromium's
// virtual devices; no part of this fixture ships or measures a live person.
async function withDevices(baseURL: string | undefined, info: TestInfo, run: (page: Page) => Promise<void>) {
  const ffmpeg = process.env.FFMPEG
  test.skip(!ffmpeg, 'Set FFMPEG to an executable to run recorded device input checks.')
  const video = info.outputPath('camera.y4m'), audio = info.outputPath('voice.wav')
  const extract = (...args: string[]) => execFileSync(ffmpeg!, ['-v', 'error', '-y', '-i', 'public/examples/line/take.mp4', ...args])
  extract('-an', '-vf', 'scale=576:384', '-pix_fmt', 'yuv420p', video)
  extract('-vn', '-ar', '48000', '-ac', '1', audio)
  const browser = await chromium.launch({ args: [
    '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${video}`, `--use-file-for-fake-audio-capture=${audio}`,
  ] })
  try {
    const page = await browser.newPage({ baseURL })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('./')
    await page.getByLabel('Choose a shot').setInputFiles('public/examples/line/shot.mp4')
    await page.getByRole('checkbox').check()
    await button(page, 'Open in studio').click()
    await button(page, 'Record take').waitFor()
    await run(page)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}

test('camera and mic lifecycle with prerecorded device inputs', async ({ baseURL }, info) => {
  await withDevices(baseURL, info, async page => {
    const tracks = () => page.locator('.camera-preview').evaluate(el => {
      const stream = (el as HTMLVideoElement).srcObject as MediaStream | null
      return stream?.getTracks().map(t => t.kind).sort() ?? []
    })
    for (const voice of [false, true]) {
      await button(page, voice ? 'Record take' : 'Rehearse').click()
      const enable = button(page, voice ? 'Enable camera & mic' : 'Enable camera')
      await expect(enable).toBeDisabled()
      expect(await tracks()).toEqual([])
      await page.getByRole('checkbox').check()
      await enable.click()
      await expect(page.locator('.count')).toBeVisible()
      expect(await tracks()).toEqual(voice ? ['audio', 'video'] : ['video'])
      await expect(page.locator('.on-picture path')).toHaveCount(2)
      await expect(page.locator('.review')).toBeVisible()
      expect(await tracks()).toEqual([])
      expect(await button(page, 'Export').isEnabled()).toBe(voice)
      await button(page, 'Tracking details').click()
      const counters = page.locator('.counters').last()
      await expect(counters).toContainText('During picture playback')
      await expect(counters).toContainText(/Median frame to result\d+ ms/)
      const count = Number(await counters.locator('dd').last().textContent())
      expect(count).toBeGreaterThan(5)
      expect(count).toBeLessThan(Number(await counters.locator('dd').first().textContent()))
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
    for (const failure of ['mic', 'pause', 'end', 'stall']) {
      const tracks = await start()
      await expect(page.locator('.on-air')).toContainText('Match the orange line')
      if (failure === 'mic') await context.evaluate(get => get().suspend())
      else await picture.evaluate((node, action) => {
        const video = node as HTMLVideoElement
        if (action === 'pause') video.pause()
        if (action === 'end') video.currentTime = video.duration
        if (action === 'stall') video.playbackRate = 0
      }, failure)
      await expect(page.getByRole('alert')).toContainText(failure === 'mic' ? /microphone.*interrupted/i : /picture/i,
        { timeout: 1500 })
      await released(tracks)
    }
    await picture.evaluate(el => { (el as HTMLVideoElement).playbackRate = 1 })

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
