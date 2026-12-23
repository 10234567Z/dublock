import { openPresage } from './presage.ts'
import { lips } from '../src/domain/geometry.ts'
import { unpack, type Update } from '../src/tracking/wire.ts'

// One short-lived native process per capture. Neither meshes nor the API key
// cross back to the browser. Every reading uses the timestamp of its input.
let width = 0, height = 0
function send(event: Update) {
  if (process.connected) process.send!(event)
}

function fail(message: string) {
  send({ type: 'error', message })
}

async function start() {
  // A connection can be cancelled while the native library is loading. Keep
  // the cancellation even if no worker has been assigned a session yet.
  let cancelled = !process.connected
  const cancelStartup = () => { cancelled = true }
  process.once('disconnect', cancelStartup)
  process.once('message', cancelStartup)
  const session = await openPresage(process.env.PRESAGE_API_KEY ?? '', ({ t, points, stable, reset }) => {
    const sample = stable && !reset ? lips(points, width, height, t) : null
    send({ type: 'reading', t, sample })
  }, fail, send)
  let stopped = false
  async function stop(drain = false) {
    if (stopped) return
    stopped = true
    try {
      await session.close(drain)
      if (drain) send({ type: 'summary', native: session.summary() })
    } catch {
      fail('SmartSpectra could not finish this measurement. Try again.')
    }
    send({ type: 'closed' })
    if (process.connected) process.disconnect()
  }
  process.off('disconnect', cancelStartup)
  process.off('message', cancelStartup)
  if (cancelled || !process.connected) return stop()
  process.once('disconnect', () => void stop())
  process.on('message', (data: Uint8Array | 'stop' | 'finish') => {
    if (stopped) return
    if (data === 'stop' || data === 'finish') return void stop(data === 'finish')
    const frame = unpack(data)
    if (!frame || (width && (frame.width !== width || frame.height !== height))) {
      return fail('Camera dimensions changed. Restart the take.')
    }
    ;({ width, height } = frame)
    const accepted = session.push(frame.rgba, width, height, frame.t)
    send({ type: accepted ? 'accepted' : 'skipped' })
  })
  send({ type: 'ready' })
}

start().catch(error => {
  // openPresage exposes only fixed, credential-free error strings.
  fail(error.message)
  if (process.connected) process.disconnect()
})
