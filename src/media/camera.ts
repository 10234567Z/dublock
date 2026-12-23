import { LipSeries } from '../domain/geometry.ts'
import type { LipSample, TrackingLog } from '../domain/model.ts'
import type { Guidance } from '../tracking/wire.ts'

// All times are milliseconds on the same performance clock, relative to the
// start of camera input. Capture time places a reading in the edit. Arrival
// time tells us whether the tracker is still replying.
type Reading = { t: number; sample: LipSample | null; arrival: number }
const expiry = 400
const maxDelay = 1200
const countIn = 3000

export class CameraReadings {
  private series = new LipSeries()
  private arrivals: number[] = []
  private delays: number[] = []
  private pending?: Reading[]
  private zero = Infinity
  private duration = 0
  private latest = -Infinity
  private received = -Infinity
  private current: LipSample | null = null
  private consecutive = 0
  private locked?: number
  private blocked = false
  private hint = ''

  get samples() { return this.series.samples }

  // Picture.play() can resolve after a frame has already been captured.
  arm() { this.pending = [] }

  sync(zero: number, duration: number) {
    this.zero = zero
    this.duration = duration
    const pending = this.pending
    this.pending = undefined
    pending?.forEach(item => this.keep(item))
  }

  private keep(item: Reading) {
    if (this.pending) {
      this.pending.push(item)
      return
    }
    const time = item.t - this.zero
    if (time < 0 || time > this.duration) return
    this.series.add(time, item.sample)
    if (item.sample) this.delays.push(Math.max(0, item.arrival - item.t))
  }

  private loseLock() {
    this.current = null
    this.consecutive = 0
    this.locked = undefined
  }

  guide({ message, blocked, t }: Guidance) {
    this.hint = message
    this.blocked = blocked
    if (!blocked) return
    if (t !== undefined) this.keep({ t, sample: null, arrival: t })
    this.loseLock()
  }

  observe(t: number, sample: LipSample | null, arrival: number) {
    if (this.blocked) sample = null
    this.keep({ t, sample, arrival })
    if (sample) this.arrivals.push(arrival)
    // Delayed results still belong in the edit, but can't rewind the monitor.
    if (t <= this.latest) return
    if (!sample || t - this.latest > 240 || arrival - this.received > expiry) this.loseLock()
    this.latest = t
    this.received = arrival
    if (!sample || arrival - t > maxDelay) return this.loseLock()
    this.current = sample
    if (++this.consecutive >= 3) this.locked ??= arrival
  }

  view(now: number) {
    while (this.arrivals[0] <= now - 1000) this.arrivals.shift()
    if (now - this.received > expiry || now - this.latest > maxDelay) this.loseLock()
    const remaining = this.locked === undefined ? undefined : this.locked + countIn - now
    const time = Math.max(0, Math.min(this.duration, now - this.zero))
    const performing = Number.isFinite(this.zero)
    const at = performing ? this.latest - this.zero : 0
    const current = at >= 0 && at <= this.duration ? this.current : null
    return {
      current, time, at: current ? at : time, hz: this.arrivals.length, hint: this.hint,
      delayed: !!current && time - at > 180,
      count: remaining === undefined ? 0 : Math.max(0, Math.ceil(remaining / 1000)),
      ready: remaining !== undefined && remaining <= 0,
    }
  }

  summary(): NonNullable<TrackingLog['camera']> {
    const sorted = this.delays.sort((a, b) => a - b)
    if (!sorted.length) return { durationMs: this.duration }
    const mid = Math.floor(sorted.length / 2)
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    return {
      durationMs: this.duration,
      medianDelayMs: Math.round(median),
    }
  }
}
