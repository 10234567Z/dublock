import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { BlobSource, EncodedPacketSink, Input, MP4 } from 'mediabunny'
import { button, fit } from './helpers'
import { withCamera } from './devices'

async function preview(page: Page) {
  await button(page, 'Film a silent shot').click()
  const enable = button(page, 'Preview camera')
  await expect(enable).toBeDisabled()
  await page.getByRole('checkbox').check()
  await enable.click()
  await expect(button(page, 'Start countdown')).toBeVisible()
  const camera = page.getByLabel('Mirrored camera preview')
  const tracks = await camera.evaluateHandle(el => ((el as HTMLVideoElement).srcObject as MediaStream).getTracks())
  expect(await tracks.evaluate(list => list.map(t => t.kind))).toEqual(['video'])
  return tracks
}

async function inspect(data: Uint8Array<ArrayBuffer>) {
  const file = new Input({ formats: [MP4], source: new BlobSource(new Blob([data])) })
  try {
    const video = (await file.getPrimaryVideoTrack())!
    const packets = []
    for await (const p of new EncodedPacketSink(video).packets()) packets.push(p.data)
    return { packets, duration: await video.computeDuration(), audio: (await file.getAudioTracks()).length }
  } finally {
    file.dispose()
  }
}

test('camera denial leaves the reference unrecorded and asks for consent again', async ({ page }) => {
  await page.goto('./')
  await button(page, 'Film a silent shot').click()
  for (const w of [320, 390, 768, 1200]) await fit(page, w)
  const enable = button(page, 'Preview camera')
  await expect(enable).toBeDisabled()
  await page.getByRole('checkbox').check()
  await enable.click()
  await expect(page.getByRole('alert')).toContainText(/camera/i)
  await expect(enable).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Film a silent shot')).toBeFocused()
})

test('cancel while camera permission is pending releases a late stream', async ({ baseURL }, info) => {
  await withCamera(baseURL, info, async page => {
    // Delay delivery of the browser's actual stream until the component is gone.
    const late = await page.evaluateHandle(() => {
      const devices = navigator.mediaDevices
      const open = devices.getUserMedia.bind(devices)
      const ready = Promise.withResolvers<MediaStream>()
      const delivery = Promise.withResolvers<void>()
      devices.getUserMedia = async constraints => {
        devices.getUserMedia = open
        const stream = await open(constraints)
        ready.resolve(stream)
        await delivery.promise
        return stream
      }
      return { stream: ready.promise, release: delivery.resolve }
    })
    await button(page, 'Film a silent shot').click()
    await page.getByRole('checkbox').check()
    await button(page, 'Preview camera').click()
    const devices = await late.evaluateHandle(async l => (await l.stream).getTracks())
    expect(await devices.evaluate(ts => ts.map(t => t.kind))).toEqual(['video'])
    await button(page, 'Cancel').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await late.evaluate(l => l.release())
    await expect.poll(() => devices.evaluate(ts => ts.map(t => t.readyState))).toEqual(['ended'])
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})

test('film a silent picture, review before tracking, then dub and export the identical picture', async ({ baseURL }, info) => {
  await withCamera(baseURL, info, async page => {
    const models: string[] = []
    page.on('request', req => { if (req.url().includes('.task')) models.push(req.url()) })
    page.on('websocket', ws => { if (ws.url().endsWith('/api/track')) models.push(ws.url()) })
    const camera = await preview(page)
    const frameRate = page.locator('.shoot-screen .mono')
    const direction = page.getByRole('dialog').getByRole('status')
    await expect(frameRate).toHaveText(/Preview · [1-9]\d? fps/)
    // The counter follows frames actually shown, independent of the source's advertised rate.
    const previewVideo = page.getByLabel('Mirrored camera preview')
    await previewVideo.evaluate(el => (el as HTMLVideoElement).pause())
    await expect(frameRate).toHaveText('Preview · 0 fps')
    await expect(direction).toContainText('Slow preview')
    await previewVideo.evaluate(el => (el as HTMLVideoElement).play())
    await expect(frameRate).toHaveText(/Preview · [1-9]\d? fps/)
    for (const w of [320, 390, 768, 1366]) await fit(page, w)
    await button(page, 'Start countdown').click()
    await expect(direction).toContainText('Get ready')
    await expect(frameRate).not.toContainText('fps')
    const finish = button(page, 'Stop filming')
    await expect(finish).toBeDisabled()
    await expect(direction).toContainText('Recording.')
    await expect(page.locator('.shoot-screen .mono')).toContainText('Rec · 02.')
    await finish.click()
    const review = page.getByLabel('Recorded silent shot')
    await expect(review).toBeVisible()
    expect(await camera.evaluate(list => list[0].readyState)).toBe('ended')
    expect(models).toEqual([])
    await expect(button(page, 'Open in studio')).toBeDisabled()
    const original = await inspect(Uint8Array.from(await review.evaluate(async el => {
      const data = await (await fetch((el as HTMLVideoElement).src)).arrayBuffer()
      return Array.from(new Uint8Array(data))
    })))
    expect(original.audio).toBe(0)
    expect(original.duration).toBeGreaterThanOrEqual(2)
    expect(original.packets.length).toBeGreaterThan(20)
    for (const w of [320, 390, 1366]) await fit(page, w)
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect(button(page, 'Open in studio')).toBeInViewport({ ratio: 1 })
    const download = page.waitForEvent('download')
    await button(page, 'Save original').click()
    const silent = await download
    expect(silent.suggestedFilename()).toBe('dublock-silent-shot.mp4')
    const copy = await inspect(new Uint8Array(await readFile(await silent.path())))
    expect(copy.audio).toBe(0)
    expect(copy.packets).toEqual(original.packets)
    expect(models).toEqual([])
    await page.getByRole('checkbox').check()
    await button(page, 'Open in studio').click()
    await button(page, 'Cancel').click()
    await expect(review).toBeVisible()
    await expect(button(page, 'Open in studio')).toBeDisabled()
    await page.getByRole('checkbox').check()
    await button(page, 'Open in studio').click()
    await expect(page.locator('.workbar')).toContainText('MediaPipe')
    expect(models.length).toBeGreaterThan(0)
    await button(page, 'Record take').click()
    await page.getByRole('checkbox').check()
    await button(page, 'Enable camera & mic').click()
    await expect(button(page, 'Export')).toBeEnabled()
    await button(page, 'Export').click()
    const saved = page.waitForEvent('download')
    await button(page, 'Save MP4').click()
    const dubbed = await inspect(new Uint8Array(await readFile(await (await saved).path())))
    expect(dubbed.audio).toBe(1)
    expect(dubbed.packets).toEqual(original.packets)
    await button(page, 'End session').last().click()
    await button(page, 'Clear session').click()
    await expect(review).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})

test('cancel, leave the tab and retake discard the camera recording', async ({ baseURL }, info) => {
  await withCamera(baseURL, info, async page => {
    const first = await preview(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await first.evaluate(list => list[0].readyState)).toBe('ended')
    const second = await preview(page)
    await button(page, 'Start countdown').click()
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('Recording.')
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Reflect.deleteProperty(document, 'hidden')
    })
    await expect(page.getByRole('alert')).toContainText('left the tab')
    expect(await second.evaluate(list => list[0].readyState)).toBe('ended')
    await page.keyboard.press('Escape')
    await preview(page)
    await button(page, 'Start countdown').click()
    await button(page, 'Cancel').focus()
    await expect(button(page, 'Stop filming')).toBeEnabled()
    await expect(button(page, 'Cancel')).toBeFocused()
    await button(page, 'Stop filming').click()
    const player = await page.getByLabel('Recorded silent shot').evaluateHandle(el => el as HTMLVideoElement)
    const previous = await player.evaluate(async video => {
      await video.play()
      if (document.pictureInPictureEnabled) await video.requestPictureInPicture()
      return video.src
    })
    await button(page, 'Retake').click()
    await expect(page.getByLabel('Recorded silent shot')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => !!document.pictureInPictureElement)).toBe(false)
    // Chromium can retain the previous URL string in currentSrc after emptying
    // a player. Check the decoder, the selected source and access to its bytes.
    expect(await player.evaluate(v => [v.readyState, v.paused, v.hasAttribute('src')])).toEqual([0, true, false])
    expect(await page.evaluate(url => fetch(url).then(() => 'available', () => 'revoked'), previous)).toBe('revoked')
    await expect(button(page, 'Preview camera')).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
