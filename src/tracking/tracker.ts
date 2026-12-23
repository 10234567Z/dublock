import type { Sensor } from '../domain/model.ts'
import { pack, type Reading, type Update } from './wire.ts'

export type Frame = HTMLCanvasElement | OffscreenCanvas
export type Tracker = Awaited<ReturnType<typeof openTracker>>
const loopback = ['127.0.0.1', 'localhost'].includes(location.hostname)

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
) {
  const { signal } = job
  signal.throwIfAborted()
  if (sensor === 'presage' && !loopback) throw new Error('Run DubLock locally to use SmartSpectra.')
  const ws = sensor === 'presage' ? new WebSocket(`ws://${location.host}/api/track`) : null
  const worker = ws ? null : new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' })
  const ready = Promise.withResolvers<void>()
  const closed = Promise.withResolvers<void>()
  let ack: ReturnType<typeof Promise.withResolvers<void>> | undefined
  let stopped = false
  let finishing = false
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
    ack?.resolve()
    closed.resolve()
  }
  signal.addEventListener('abort', dispose, { once: true })
  function receive(event: Update) {
    if (stopped) return
    switch (event.type) {
      case 'ready': clearTimeout(timer); ready.resolve(); break
      case 'accepted': clearTimeout(timer); ack?.resolve(); break
      case 'reading': read(event); break
      case 'error': job.abort(new Error(event.message)); break
      case 'closed': closed.resolve(); break
    }
  }
  if (ws) {
    const disconnected = () => {
      if (!stopped && !finishing) job.abort(new Error('Lost the local SmartSpectra connection. Check the server.'))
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
      ack = Promise.withResolvers<void>()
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
        await ack.promise
        signal.throwIfAborted()
        return true
      } finally {
        ack = undefined
      }
    },
    async finish() {
      await ack?.promise
      signal.throwIfAborted()
      if (ws && !stopped) {
        // The native flow limiter may still be delivering final measurements.
        await wait(500, signal)
        finishing = true
        watch(5000)
        ws.send('stop')
        await closed.promise
        signal.throwIfAborted()
      }
      dispose()
    },
    dispose,
  }
}
