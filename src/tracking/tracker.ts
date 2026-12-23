import type { Sensor, TrackingLog } from '../domain/model.ts'
import { pack, type Guidance, type Reading, type Update } from './wire.ts'

export type Frame = HTMLCanvasElement | OffscreenCanvas
export type Tracker = Awaited<ReturnType<typeof openTracker>>
const loopback = import.meta.env.BASE_URL === '/' && ['127.0.0.1', 'localhost'].includes(location.hostname)

/** A public static build must never probe services running on a visitor's computer. */
export async function configured() {
  if (!loopback) return false
  try {
    const result = await fetch('/api/status', { signal: AbortSignal.timeout(2200) })
    return result.ok && (await result.json()).configured === true
  } catch {
    return false
  }
}

export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve() }, ms)
    function cancel() { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export async function openTracker(
  sensor: Sensor,
  job: AbortController,
  read: (event: Reading) => void,
  guide?: (event: Guidance) => void,
) {
  const { signal } = job
  signal.throwIfAborted()
  if (sensor === 'presage' && !loopback) throw new Error('Run DubLock locally to use SmartSpectra.')
  const ws = sensor === 'presage' ? new WebSocket(`ws://${location.host}/api/track`) : null
  const worker = ws ? null : new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' })
  const ready = Promise.withResolvers<void>()
  const closed = Promise.withResolvers<void>()
  let ack: ReturnType<typeof Promise.withResolvers<boolean>> | undefined
  const log: TrackingLog = { frames: 0, usable: 0 }
  const usable = new Set<number>()
  let stopped = false
  let finishing = false
  let drained = false
  let guidance = ''
  let timer: number
  let last = -Infinity

  const watch = (ms: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(() => job.abort(new Error('Tracking timed out. Check your connection and retry.')), ms)
  }
  function dispose() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    signal.removeEventListener('abort', dispose)
    worker?.terminate()
    ws?.close()
    // Always settle waiters on cancellation, including during startup.
    ready.resolve()
    ack?.resolve(false)
    closed.resolve()
  }
  signal.addEventListener('abort', dispose, { once: true })
  function receive(event: Update) {
    if (stopped) return
    switch (event.type) {
      case 'ready': clearTimeout(timer); ready.resolve(); break
      case 'accepted': case 'skipped': clearTimeout(timer); ack?.resolve(event.type === 'accepted'); break
      case 'reading':
        if (event.sample) usable.add(event.t)
        else usable.delete(event.t)
        log.usable = usable.size
        read(event)
        break
      case 'guidance':
        guidance = event.message
        guide?.(event)
        break
      case 'summary': log.native = event.native; break
      case 'error': job.abort(new Error(event.message)); break
      case 'closed':
        if (!finishing) job.abort(new Error('The local tracking session stopped early. Retry the take.'))
        drained = true
        closed.resolve()
        break
    }
  }
  if (ws) {
    const disconnected = () => {
      if (!stopped && !drained) job.abort(new Error('Lost the local SmartSpectra connection. Check the server.'))
    }
    ws.onerror = disconnected
    ws.onclose = disconnected
    ws.onmessage = event => receive(JSON.parse(event.data))
  } else if (worker) {
    worker.onmessage = event => receive(event.data)
    worker.onerror = () => job.abort(new Error('On-device tracking failed to start. Reload and retry.'))
  }
  watch(30000)
  await ready.promise
  signal.throwIfAborted()
  return {
    async frame(canvas: Frame, t: number) {
      signal.throwIfAborted()
      // No backlog. The live caller can discard a late frame instead of measuring it twice.
      if (stopped || finishing || ack || t <= last) return false
      last = t
      ack = Promise.withResolvers<boolean>()
      log.frames++
      watch(6000)
      try {
        if (ws) {
          const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
          ws.send(pack(ctx.getImageData(0, 0, canvas.width, canvas.height), t))
        } else {
          const frame = await createImageBitmap(canvas)
          if (stopped) { frame.close(); signal.throwIfAborted(); return false }
          worker!.postMessage({ frame, t }, [frame])
        }
        const accepted = await ack.promise
        signal.throwIfAborted()
        return accepted
      } finally {
        ack = undefined
      }
    },
    async finish() {
      await ack?.promise
      signal.throwIfAborted()
      if (ws && !stopped) {
        // Await the native graph drain rather than estimating inference latency.
        finishing = true
        watch(14000)
        ws.send('stop')
        await closed.promise
        signal.throwIfAborted()
        if (!log.native?.accepted) throw new Error('SmartSpectra accepted no frames. Check the SDK and retry.')
        if (!log.native.landmarks) throw new Error(`SmartSpectra returned no landmarks. ${guidance || 'Check lighting or reopen with MediaPipe.'}`)
        if (!log.native.mapped) throw new Error('SmartSpectra timestamps did not match the input. Check the SDK version.')
        if (!log.usable) throw new Error(`SmartSpectra found no stable, usable lips. ${guidance || 'Move closer and look forward.'}`)
      }
      dispose()
      return log
    },
    dispose,
  }
}
