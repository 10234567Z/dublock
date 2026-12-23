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
  const session = await openPresage(process.env.PRESAGE_API_KEY ?? '', ({ t, points, stable, reset }) => {
    const sample = stable && !reset ? lips(points, width, height, t) : null
    send({ type: 'reading', t, sample })
  }, fail)
  let stopped = false
  async function stop() {
    if (stopped) return
    stopped = true
    await session.close().catch(() => {})
    send({ type: 'closed' })
    if (process.connected) process.disconnect()
  }
  process.once('disconnect', () => void stop())
  process.on('message', (data: Uint8Array | 'stop') => {
    if (stopped) return
    if (data === 'stop') return void stop()
    const frame = unpack(data)
    if (!frame || (width && (frame.width !== width || frame.height !== height))) {
      return fail('Camera dimensions changed. Restart the take.')
    }
    ;({ width, height } = frame)
    session.push(frame.rgba, width, height, frame.t)
    send({ type: 'accepted' })
  })
  send({ type: 'ready' })
}

start().catch(error => {
  // openPresage exposes only fixed, credential-free error strings.
  fail(error.message)
  if (process.connected) process.disconnect()
})
