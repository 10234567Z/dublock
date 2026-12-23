import assert from 'node:assert/strict'
import test from 'node:test'
import { PixelFormat, SmartSpectraErrorCode as Code, SmartSpectraSDK, ValidationCode as Status } from '@smartspectra/node-sdk'
import { Metrics } from '@smartspectra/node-sdk/messages'
import { openPresage, type PresageSample } from '../server/presage.ts'
import { startSession } from '../server/presage/session.ts'
import type { Guidance } from '../src/tracking/wire.ts'

// Use the binding's real listener dispatch and protobuf codec. Never create a
// native session: the constructor is lazy and all native operations are replaced.
class TestSession extends SmartSpectraSDK {
  calls: string[] = []
  frames: Parameters<SmartSpectraSDK['sendFrame']>[] = []
  startFailure?: number
  frameFailure?: number

  override useCustomInput() {
    this.calls.push('custom')
    return super.useCustomInput()
  }
  override start() {
    this.calls.push('start')
    if (this.startFailure) throw Object.assign(new Error('private context'), { code: this.startFailure })
  }
  override sendFrame(...args: Parameters<SmartSpectraSDK['sendFrame']>) {
    if (this.frameFailure) throw { code: this.frameFailure, message: 'private context' }
    this.frames.push(args)
    return true
  }
  override async stopAsync() { this.calls.push('stop') }
  override async destroy() { this.calls.push('destroy') }
  emit(...args: unknown[]) {
    (this as unknown as { _emit(...args: unknown[]): void })._emit(...args)
  }
  metrics(face: Parameters<typeof Metrics.encode>[0]['face'], us: number) {
    this.emit('metrics', Buffer.from(Metrics.encode({ face }).finish()), us)
  }
}

const rgba = new Uint8Array(24)
const value = [{ x: 0.25, y: 0 }, { x: 100, y: 25 }]

async function setup() {
  const sdk = new TestSession()
  const samples: PresageSample[] = []
  const errors: string[] = []
  const guidance: Guidance[] = []
  const session = await startSession(sdk, s => samples.push(s), e => errors.push(e), g => guidance.push(g))
  return { ...session, sdk, samples, errors, guidance }
}

test('validation coalesces repeated codes, excludes SDK text and marks blocked input times', async () => {
  const { sdk, push, close, guidance, samples, errors } = await setup()
  for (const t of [0, 33, 66, 99, 132, 165]) push(rgba, 3, 2, t)
  const stamp = (i: number) => sdk.frames[i][5]
  const status = (code: number, i: number) => sdk.emit('validationStatus', code, stamp(i), 'private context')
  status(Status.kTooDark, 0)
  status(Status.kTooDark, 1)
  status(Status.kNoFaceFound, 2)
  status(Status.kFrameRateTooLow, 0) // late
  status(Status.kMultipleFacesFound, 3)
  status(Status.kOk, 4)
  status(9999, 4)
  status(Status.kFrameRateTooLow, 5)
  sdk.metrics({ landmarks: [2, 3, 4, 5].map(i => ({ timestamp: stamp(i), value, stable: true })) }, stamp(5))
  await close()
  status(Status.kFaceTooHigh, 5)
  assert.deepEqual(guidance.map(g => [g.t, g.message, g.blocked]), [
    [0, 'Add light in front of your face.', false],
    [66, 'Bring your face into view.', true],
    [99, 'Keep only one face in view.', true],
    [132, '', false],
    [165, 'Low frame rate. Aim for 30 fps.', false],
  ])
  assert.deepEqual(samples.map(s => [s.t, s.stable]), [[66, false], [99, false], [132, true], [165, true]])
  assert.deepEqual(errors, [])
})

test('late validation retracts only the affected interval, independently of the newest live hint', async () => {
  const { sdk, push, close, guidance, samples, summary } = await setup()
  for (const t of [0, 33, 66, 99, 132, 165, 198]) push(rgba, 3, 2, t)
  const stamp = (i: number) => sdk.frames[i][5]
  sdk.metrics({ landmarks: [0, 1, 2, 3, 5, 6].map(i => ({ timestamp: stamp(i), value, stable: true })) }, stamp(6))
  sdk.emit('validationStatus', Status.kTooBright, stamp(6))
  sdk.emit('validationStatus', Status.kMultipleFacesFound, stamp(1))
  sdk.emit('validationStatus', Status.kMultipleFacesFound, stamp(1))
  sdk.emit('validationStatus', Status.kOk, stamp(3))
  sdk.emit('validationStatus', Status.kNoFaceFound, stamp(4))
  sdk.destroy = async () => sdk.emit('validationStatus', Status.kOk, stamp(5))
  await close(true)
  assert.deepEqual(guidance.map(g => g.t), [198])
  const final = new Map(samples.map(s => [s.t, s.stable]))
  assert.deepEqual([...final.entries()].sort(([a], [b]) => a - b), [
    [0, true], [33, false], [66, false], [99, true], [132, false], [165, true], [198, true],
  ])
  assert.equal(samples.filter(s => s.t === 33).length, 2)
  assert.equal(summary().mapped, 6)
  assert.equal(summary().landmarks, 6)
})

test('a full 15 second clip can drain all 450 timestamps without eviction', async () => {
  const { sdk, push, close, samples, summary } = await setup()
  for (let i = 0; i < 450; i++) assert.ok(push(rgba, 3, 2, i * 1000 / 30))
  sdk.destroy = async () => sdk.metrics({
    landmarks: sdk.frames.map(([, , , , , timestamp]) => ({ timestamp, value, stable: true })),
  }, sdk.frames[449][5])
  await close(true)
  assert.equal(samples.length, 450)
  assert.equal(samples[0].t, 0)
  assert.equal(summary().mapped, 450)
  assert.equal(summary().stable, 450)
})

test('custom input accepts pre-roll immediately and matches batched landmark timestamps', async () => {
  const { sdk, push, close, samples } = await setup()
  assert.deepEqual(sdk.calls, ['custom', 'start'])
  const before = Date.now() * 1000
  for (const t of [-33.3333, 0, 33.3333]) assert.equal(push(rgba, 3, 2, t), true)
  const [a, b, c] = sdk.frames.map(frame => frame[5])
  assert.ok(a >= before && a <= Date.now() * 1000)
  assert.deepEqual(sdk.frames[0], [rgba, 3, 2, 12, PixelFormat.kRGBA, a])
  assert.deepEqual([b - a, c - b], [33333, 33333])
  sdk.metrics({ landmarks: [
    { timestamp: a, value, stable: true },
    { timestamp: b, value, stable: false, reset: true },
    { timestamp: b + 1, value, stable: true },
  ] }, c)
  sdk.metrics({ landmarks: [{ timestamp: a, value }] }, c)
  sdk.metrics({ landmarks: [{ value, stable: true, reset: true }] }, c)
  assert.deepEqual(samples, [
    { t: -33.3333, points: value, stable: true, reset: false },
    { t: 0, points: value, stable: false, reset: true },
    { t: 33.3333, points: value, stable: true, reset: true },
  ])
  await close()
})

test('ignores invalid input, dropped frames and empty packets; preserves reset without points', async () => {
  const { sdk, push, close, samples, errors, summary } = await setup()
  assert.equal(push(rgba, 2, 2, 0), false)
  assert.equal(push(rgba, 3, 2, NaN), false)
  sdk.frameFailure = Code.kInvalidState
  assert.equal(push(rgba, 3, 2, -1), false)
  sdk.frameFailure = undefined
  assert.equal(push(rgba, 3, 2, 0), true)
  assert.equal(push(rgba, 3, 2, 0), false)
  assert.equal(push(rgba, 3, 2, -1), false)
  assert.equal(push(rgba, 3, 2, 33), true)
  assert.equal(push(rgba, 3, 2, 66), true)
  const [a, b, c] = sdk.frames.map(frame => frame[5])
  sdk.emit('frameSentThrough', false, a)
  sdk.metrics({}, b)
  sdk.metrics({ landmarks: [{ timestamp: a, value }, { timestamp: b, reset: true }] }, b)
  sdk.metrics({ landmarks: [{ timestamp: c, value: [{ x: NaN, y: 2 }], stable: true }] }, c)
  assert.deepEqual(samples, [
    { t: 33, points: [], stable: false, reset: true },
    { t: 66, points: [], stable: false, reset: false },
  ])
  assert.equal(summary().resets, 1)
  assert.equal(summary().stable, 0)
  assert.deepEqual(errors, [])
  await close()
})

test('missing key and startup authentication errors reject safely and release before retry', async () => {
  await assert.rejects(openPresage(' ', () => assert.fail(), assert.fail), /key is required/)
  const sdk = new TestSession()
  sdk.startFailure = Code.kAuthenticationFailed
  await assert.rejects(startSession(sdk, () => assert.fail(), assert.fail), {
    message: 'Presage authentication failed. Check your API key.',
  })
  assert.deepEqual(sdk.calls, ['custom', 'start', 'stop', 'destroy'])
})

test('an error callback during start rejects once and destroys even if stop fails', async () => {
  const sdk = new TestSession()
  sdk.start = () => sdk.emit('error', Code.kCreditExhausted, 'private context', false)
  sdk.stopAsync = async () => { throw new Error('private context') }
  const errors: string[] = []
  await assert.rejects(startSession(sdk, () => assert.fail(), e => errors.push(e)), {
    message: 'Your Presage account is out of credits.',
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(sdk.calls, ['custom', 'destroy'])
})

test('runtime authorization failure reports once, stops input and shares teardown', async () => {
  const { sdk, push, close, samples, errors } = await setup()
  push(rgba, 3, 2, 0)
  sdk.emit('error', Code.kMetricNotAuthorized, 'private context', false)
  sdk.emit('error', Code.kProcessingFailed, 'private context', false)
  sdk.metrics({ landmarks: [{ value }] }, sdk.frames[0][5])
  assert.equal(push(rgba, 3, 2, 33), false)
  await Promise.all([close(), close()])
  assert.deepEqual(samples, [])
  assert.deepEqual(errors, ['This Presage key does not have access to face landmarks.'])
  assert.deepEqual(sdk.calls, ['custom', 'start', 'stop', 'destroy'])
})

test('a rejected timestamp gap requires a new capture', async () => {
  const { sdk, push, close, errors } = await setup()
  sdk.frameFailure = Code.kTimestampGap
  assert.equal(push(rgba, 3, 2, 1000), false)
  assert.deepEqual(errors, ['Camera feed interrupted. Restart capture.'])
  await close()
})

test('normal finish accepts pending metrics during native drain; cancellation discards them', async () => {
  for (const drain of [true, false]) {
    const { sdk, push, close, samples, summary } = await setup()
    push(rgba, 3, 2, 40)
    push(rgba, 3, 2, 80)
    push(rgba, 3, 2, 120)
    const [a, b, c] = sdk.frames.map(frame => frame[5])
    sdk.emit('frameSentThrough', false, a)
    sdk.stopAsync = async () => sdk.metrics({ landmarks: [{ value, stable: true }] }, b)
    sdk.destroy = async () => sdk.metrics({ landmarks: [{ value, stable: true }] }, c)
    await close(drain)
    assert.deepEqual(samples.map(s => s.t), drain ? [80, 120] : [])
    assert.equal(summary().accepted, 3)
    assert.equal(summary().dropped, 1)
    assert.equal(summary().stable, samples.length)
    assert.equal(summary().mapped, samples.length)
  }
})
