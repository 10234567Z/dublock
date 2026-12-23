import {
  MetricType, PixelFormat, SmartSpectraErrorCode as Code, SmartSpectraLogLevel, SmartSpectraSDK,
} from '@smartspectra/node-sdk'
import { decodeMetrics } from '@smartspectra/node-sdk/messages'
import type { PresageSample } from '../presage.ts'

// Native messages may contain configuration or credentials. Only expose fixed text.
function message(code: unknown) {
  switch (code) {
    case Code.kAuthenticationFailed: return 'Presage authentication failed. Check your API key.'
    case Code.kMetricNotAuthorized: return 'This Presage key does not have access to face landmarks.'
    case Code.kCreditExhausted: return 'Your Presage account is out of credits.'
    case Code.kNetworkError: return 'Could not reach Presage. Check your connection and retry.'
    case Code.kServerError: return 'Presage is unavailable. Please try again later.'
    case Code.kConfigurationFailed: return 'Presage could not configure face tracking.'
    case Code.kSustainedLowFrameRate: return 'Camera frame rate too low. Improve lighting and retry at 30 fps.'
    case Code.kTimestampGap: return 'Camera feed interrupted. Restart capture.'
    default: return 'Presage face tracking failed. Restart capture.'
  }
}

function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined
}

export function createSession(apiKey: string) {
  try {
    return new SmartSpectraSDK({
      apiKey,
      requestedMetrics: [MetricType.FACE_LANDMARKS],
      enableTelemetry: false,
      logLevel: SmartSpectraLogLevel.kNone,
    })
  } catch (error) {
    throw new Error(message(errorCode(error)))
  }
}

export async function startSession(
  sdk: SmartSpectraSDK,
  onSample: (sample: PresageSample) => void,
  onError: (message: string) => void,
) {
  const pending = new Map<number, number>()
  let offsetUs: number | undefined
  let lastUs = 0
  let notReadyFrames = 0
  let starting = true
  let failure: string | undefined
  let closing: Promise<void> | undefined
  let draining = false
  const stats = { accepted: 0, dropped: 0, landmarks: 0, mapped: 0, stable: 0, resets: 0, points: 0 }

  async function release() {
    try {
      await sdk.stopAsync()
    } finally {
      // stopAsync can resolve with a worker still relaying a callback. Only
      // destroy joins all native workers and releases the FFI trampolines.
      try {
        await sdk.destroy()
      } finally {
        draining = false
        pending.clear()
      }
    }
  }

  function close(drain = false) {
    if (closing) return closing
    draining = drain
    if (!drain) pending.clear()
    // Leave the FFI callback before stopping; stop can itself deliver callbacks.
    return closing = Promise.resolve().then(release).catch(() => {
      throw new Error('Could not release Presage. Restart the capture worker.')
    })
  }

  function fail(code: unknown) {
    if ((closing && !draining) || failure) return
    failure = message(code)
    if (starting) return
    if (!closing) void close().catch(() => {}) // The original error takes precedence.
    onError(failure)
  }

  try {
    sdk.on('error', fail)
    sdk.on('frameSentThrough', (sent, us) => {
      if (!sent && pending.delete(us)) stats.dropped++
    })
    sdk.on('metrics', (buffer, packetUs) => {
      if ((closing && !draining) || failure) return
      try {
        const sets = decodeMetrics(buffer).face?.landmarks ?? []
        stats.landmarks += sets.length
        for (const set of sets) {
          // A packet can batch frames. Only a singleton can use packet time
          // when its per-set protobuf int64 timestamp is absent (zero).
          const us = Number(set.timestamp ?? 0) || (sets.length === 1 ? packetUs : 0)
          const t = pending.get(us)
          if (t === undefined) continue
          pending.delete(us)
          stats.mapped++
          let points = (set.value ?? []).map(({ x, y }) => ({ x: x!, y: y! }))
          stats.points = Math.max(stats.points, points.length)
          // A mapped set with missing coordinates still marks a gap. The
          // browser needs that boundary even when no lip geometry survives.
          if (points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) points = []
          if (set.reset) stats.resets++
          if (set.stable && !set.reset && points.length) stats.stable++
          onSample({ t, points, stable: !!set.stable && points.length > 0, reset: !!set.reset })
        }
      } catch {
        fail(Code.kProcessingFailed)
      }
    })
    sdk.useCustomInput()
    // Synchronous custom start authenticates and arms sendFrame. Waiting for
    // metrics here would block the caller from providing the first frame.
    sdk.start()
    starting = false
    if (failure) throw new Error(failure)
  } catch (error) {
    await close().catch(() => {})
    throw new Error(failure ?? message(errorCode(error)))
  }

  function push(rgba: Uint8Array, width: number, height: number, t: number) {
    if (closing || !Number.isInteger(width) || !Number.isInteger(height) ||
        width <= 0 || height <= 0 || rgba.byteLength !== width * height * 4) return false
    const relativeUs = Math.round(t * 1000)
    if (!Number.isSafeInteger(relativeUs)) return false
    // Anchor once, so IPC jitter and wall-clock corrections can't move the take.
    offsetUs ??= Date.now() * 1000 - relativeUs
    const us = offsetUs + relativeUs
    if (!Number.isSafeInteger(us) || us <= lastUs) return false
    pending.set(us, t)
    // Frames without a detected face may never produce a packet.
    if (pending.size > 256) pending.delete(pending.keys().next().value!)
    try {
      if (sdk.sendFrame(rgba, width, height, width * 4, PixelFormat.kRGBA, us)) {
        lastUs = us
        stats.accepted++
        return !closing
      }
    } catch (error) {
      const code = errorCode(error)
      // A timestamp gap doesn't advance the native timeline, so subsequent
      // frames would keep failing. Let the host start a fresh capture.
      // Allow a short startup race without retrying stale frames or silently
      // dropping a whole capture if the graph never becomes ready.
      const warmingUp = code === Code.kInvalidState && !lastUs && ++notReadyFrames <= 30
      if (code !== Code.kNonMonotonicTimestamp && !warmingUp) fail(code)
    }
    pending.delete(us)
    return false
  }

  return { push, close, summary: () => ({ ...stats, version: SmartSpectraSDK.version }) }
}
