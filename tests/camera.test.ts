import assert from 'node:assert/strict'
import test from 'node:test'
import { CameraReadings } from '../src/media/camera.ts'

// Clock and buffer arithmetic only. These values never come from a device.
const point = { t: 0, width: .5, open: .1, contour: [] }

test('steady delayed callbacks can start the countdown without changing the source clock', () => {
  const camera = new CameraReadings()
  for (let t = 0; t <= 3100; t += 40) {
    camera.observe(t, point, t + 360)
    const view = camera.view(t + 370)
    assert.equal(view.current, point)
    assert.equal(view.ready, t + 10 >= 3080)
    assert.equal(view.time, 0)
    if (t >= 1000) assert.equal(view.hz, 25)
  }
  assert.equal(camera.samples.length, 0)
  camera.arm()
  camera.sync(3500, 2000)
  camera.observe(3400, point, 3760)
  assert.equal(camera.view(3765).current, null)
  camera.observe(3520, point, 3880)
  const view = camera.view(3885)
  assert.equal(view.at, 20)
  assert.equal(view.time, 385)
  assert.equal(view.delayed, true)
  assert.equal(camera.samples.length, 1)
  assert.deepEqual(camera.summary(), { durationMs: 2000, medianDelayMs: 360, receivedByEnd: 1 })
})

test('a single burst or old callbacks cannot keep a missing performer on screen', () => {
  const camera = new CameraReadings()
  for (const t of [0, 40, 80]) camera.observe(t, point, 280)
  assert.equal(camera.view(300).count, 3)
  assert.equal(camera.view(700).current, null)
  assert.equal(camera.view(700).count, 0)
  for (const t of [120, 160, 200]) camera.observe(t, point, 3500)
  assert.equal(camera.view(3500).current, null)
  assert.equal(camera.view(3500).ready, false)
})

test('even one lost observation between UI refreshes restarts the whole count-in', () => {
  const camera = new CameraReadings()
  for (let t = 0; t < 2600; t += 40) camera.observe(t, point, t + 15)
  assert.equal(camera.view(2580).count, 1)
  camera.observe(2600, null, 2720)
  for (const t of [2640, 2680, 2720]) camera.observe(t, point, 2725)
  assert.equal(camera.view(2730).count, 3)
  camera.guide({ type: 'guidance', message: 'Keep only one face in view.', blocked: true, t: 2760 })
  assert.equal(camera.view(2780).count, 0)
  camera.observe(2800, point, 2810)
  assert.equal(camera.view(2820).current, null)
  camera.guide({ type: 'guidance', message: '', blocked: false })
  for (const t of [2840, 2880, 2920]) camera.observe(t, point, t + 15)
  assert.equal(camera.view(2940).count, 3)
  assert.equal(camera.view(2940).hint, '')
})

test('startup and drain cover the shot exactly, including out-of-order reads and gaps', () => {
  const camera = new CameraReadings()
  camera.observe(20, point, 50)
  camera.arm()
  camera.observe(960, point, 990)
  camera.observe(1000, point, 1020)
  camera.observe(1040, point, 1070)
  camera.sync(1000, 1500)
  camera.observe(1080, null, 1100)
  camera.guide({ type: 'guidance', message: 'Bring your face into view.', blocked: true, t: 1080 })
  camera.guide({ type: 'guidance', message: '', blocked: false, t: 1120 })
  camera.observe(1120, point, 1160)
  camera.observe(1210, point, 1280)
  camera.observe(1160, point, 1310)
  assert.equal(camera.view(1320).at, 210)
  camera.observe(2500, point, 2750)
  camera.observe(2540, point, 2800)
  assert.deepEqual(camera.samples.map(v => v.t), [0, 40, 120, 160, 210, 1500])
  assert.equal(camera.samples[1].gapAfter, true)
  assert.equal(camera.samples[2].gapBefore, true)
  assert.deepEqual(camera.summary(), { durationMs: 1500, medianDelayMs: 55, receivedByEnd: 5 })
})

test('block the monitor immediately but apply later corrections to the right capture times', () => {
  const camera = new CameraReadings()
  camera.sync(1000, 1800)
  camera.observe(1000, point, 1020)
  camera.observe(1040, point, 1080)
  camera.observe(1120, null, 1130)
  camera.guide({ type: 'guidance', t: 1120, message: 'Keep only one face in view.', blocked: true })
  camera.observe(1080, point, 1140) // older, still usable
  assert.equal(camera.view(1140).current, null)
  camera.guide({ type: 'guidance', t: 1200, message: '', blocked: false })
  camera.observe(1160, point, 1220) // from the blocked interval, awaiting drain
  assert.equal(camera.view(1230).current, null)
  camera.observe(1200, point, 1240)
  camera.observe(1240, point, 1350)
  camera.observe(1160, null, 1360)
  assert.equal(camera.view(1360).current, point)
  camera.observe(1240, null, 1370)
  assert.equal(camera.view(1370).current, null)
  assert.equal(camera.view(1370).hz, 4)
  assert.deepEqual(camera.samples.map(s => s.t), [0, 40, 80, 200])
  assert.deepEqual(camera.summary(), { durationMs: 1800, medianDelayMs: 40, receivedByEnd: 4 })
})

test('the countdown alone leaves a completely unmeasured take', () => {
  const camera = new CameraReadings()
  for (let t = 0; t < 4000; t += 40) camera.observe(t, point, t + 20)
  assert.equal(camera.view(3990).ready, true)
  camera.arm()
  camera.sync(4000, 2000)
  camera.observe(4050, null, 4070)
  assert.equal(camera.samples.length, 0)
  assert.equal(camera.summary()?.medianDelayMs, undefined)
  assert.equal(camera.summary().receivedByEnd, 0)
})

test('only unretracted performance readings received before the end can guide a live take', () => {
  const camera = new CameraReadings()
  camera.sync(800, 1650)
  camera.observe(790, point, 810) // pre-roll
  camera.observe(800, point, 815)
  camera.observe(1000, point, 1080)
  camera.observe(2300, point, 2460) // arrived in the drain
  camera.observe(1000, null, 2500)
  camera.observe(1000, point, 2540) // a repeated measurement cannot fill the gap
  assert.deepEqual(camera.samples.map(p => p.t), [0, 1500])
  assert.deepEqual(camera.summary(), { durationMs: 1650, medianDelayMs: 88, receivedByEnd: 1 })
})
