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
  // Validation can arrive before or after the corresponding landmarks.
  // The monitor may withhold a reading immediately; the edit follows the
  // worker's final timestamp-specific corrections after it drains.
  private monitor = new LipSeries()
  private blocks: { from: number; until: number }[] = []
  private arrivals = new Map<number, number>()
  private delays = new Map<number, number>()
  private pending?: Reading[]
  private zero = Infinity
  private duration = 0
  private observedThrough = -Infinity
  private latest = -Infinity
  private received = -Infinity
  private current: LipSample | null = null
  private consecutive = 0
  private runStart = Infinity
  private locked?: number
  private blocked = false
  private resumeAt = -Infinity
  private hint = ''

  get samples() { return this.series.samples }

  // Picture.play() can resolve after a frame has already been captured.
  arm() { this.pending = [] }

  sync(zero: number, duration: number) {
    this.zero = zero
    this.duration = duration
    const pending = this.pending
    this.pending = undefined
    for (const { from, until } of this.blocks) {
      if (until > zero) this.monitor.add(Math.max(0, from - zero), null)
    }
    pending?.forEach(item => this.keep(item))
  }

  private blockedAt(t: number) {
    return this.blocks.some(({ from, until }) => from <= t && t < until)
  }

  private keep(item: Reading) {
    if (this.pending) {
      this.pending.push(item)
      return
    }
    const time = item.t - this.zero
    if (time < 0 || time > this.duration) return
    this.series.add(time, item.sample)
    this.monitor.add(time, this.blockedAt(item.t) ? null : item.sample)
    if (item.sample) this.delays.set(time, Math.max(0, item.arrival - item.t))
    else this.delays.delete(time)
  }

  private loseLock() {
    this.current = null
    this.consecutive = 0
    this.runStart = Infinity
    this.locked = undefined
  }

  guide({ message, blocked, t }: Guidance) {
    this.hint = message
    if (blocked && !this.blocked) {
      const from = t ?? this.observedThrough
      this.blocks.push({ from, until: Infinity })
      // A warning can follow the first results for its interval. Remove them
      // from the trace and insert a boundary even if it had no landmarks.
      const start = Math.max(0, from - this.zero)
      if (Number.isFinite(this.zero)) {
        this.monitor.add(start, null)
        for (const p of this.monitor.samples.slice()) {
          if (p.t >= start) this.monitor.add(p.t, null)
        }
      }
    }
    if (!blocked && this.blocked) {
      this.resumeAt = t ?? this.observedThrough
      this.blocks.at(-1)!.until = this.resumeAt
    }
    this.blocked = blocked
    if (blocked) this.loseLock()
  }

  observe(t: number, sample: LipSample | null, arrival: number) {
    // The worker marks invalid capture times with explicit gaps. The current
    // guidance must never erase a valid earlier result arriving in a batch.
    this.keep({ t, sample, arrival })
    this.observedThrough = Math.max(this.observedThrough, t)
    if (sample) this.arrivals.set(t, arrival)
    else this.arrivals.delete(t)
    // A delayed correction can invalidate one of the frames that earned the
    // current countdown. Older gaps cannot interrupt a new qualifying run.
    const counting = !Number.isFinite(this.zero) && !this.pending
    if (!sample && (t === this.latest || (counting && t >= this.runStart))) this.loseLock()
    // Delayed results still belong in the edit, but can't rewind the monitor.
    if (this.blocked || t < this.resumeAt || t <= this.latest) return
    if (!sample || t - this.latest > 240 || arrival - this.received > expiry) this.loseLock()
    this.latest = t
    this.received = arrival
    if (!sample || arrival - t > maxDelay) return this.loseLock()
    this.current = sample
    if (!this.consecutive) this.runStart = t
    if (++this.consecutive >= 3) this.locked ??= arrival
  }

  view(now: number) {
    for (const [t, arrival] of this.arrivals) {
      if (arrival > now - 1000) break
      this.arrivals.delete(t)
    }
    if (now - this.received > expiry || now - this.latest > maxDelay) this.loseLock()
    const remaining = this.locked === undefined ? undefined : this.locked + countIn - now
    const time = Math.max(0, Math.min(this.duration, now - this.zero))
    const performing = Number.isFinite(this.zero)
    const at = performing ? this.latest - this.zero : 0
    const current = at >= 0 && at <= this.duration ? this.current : null
    let hz = 0
    for (const t of this.arrivals.keys()) if (!this.blockedAt(t)) hz++
    return {
      current, time, at: current ? at : time, hz, hint: this.hint, samples: this.monitor.samples,
      observedThrough: Math.max(0, this.observedThrough - this.zero),
      delayed: !!current && time - at > 180,
      count: remaining === undefined ? 0 : Math.max(0, Math.ceil(remaining / 1000)),
      ready: remaining !== undefined && remaining <= 0,
    }
  }

  summary(): Omit<NonNullable<TrackingLog['camera']>, 'callbacks' | 'rateLimited'> {
    // A late result is useful for editing but could not guide the performer.
    // Apply the same retractions as the edit, including those received on stop.
    const sorted: number[] = []
    let receivedByEnd = 0
    for (const { t } of this.samples) {
      const delay = this.delays.get(t)!
      sorted.push(delay)
      if (t + delay <= this.duration) receivedByEnd++
    }
    if (!sorted.length) return { durationMs: this.duration, receivedByEnd }
    sorted.sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    return {
      durationMs: this.duration,
      receivedByEnd,
      medianDelayMs: Math.round(median),
    }
  }
}
