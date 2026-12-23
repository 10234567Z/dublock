import { fork } from 'node:child_process'
import type { Server } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'
import { maxPacket, type Update } from '../src/tracking/wire.ts'

export function localHost(host: string | undefined, port: number) {
  return host === `localhost:${port}` || host === `127.0.0.1:${port}`
}

export function attachBridge(server: Server, port: number, key: string) {
  const bridge = new WebSocketServer({ noServer: true, maxPayload: maxPacket, perMessageDeflate: false })
  let inUse = false
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/api/track' || !key || !localHost(req.headers.host, port) ||
        req.headers.origin !== `http://${req.headers.host}`) {
      socket.destroy()
      return
    }
    bridge.handleUpgrade(req, socket, head, ws => {
      ws.on('error', () => ws.terminate())
      function send(event: Update) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event))
      }
      if (inUse) {
        send({ type: 'error', message: 'SmartSpectra is busy. End the other session and try again.' })
        return ws.close()
      }
      inUse = true
      const child = fork(new URL('./capture.ts', import.meta.url), [], {
        serialization: 'advanced', execArgv: ['--import', 'tsx'],
        env: { ...process.env, PRESAGE_API_KEY: key },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      })
      let stopping = false
      let pending = 0
      let ready = false
      // Loading and authentication have a separate budget. A slow start
      // must not consume the count-in, face acquisition or recording time.
      let expiry = setTimeout(() => stop('SmartSpectra took too long to start. Please retry.'), 30000)
      let deadline: NodeJS.Timeout | undefined
      function stop(message?: string, drain = false) {
        if (stopping) return
        if (message) send({ type: 'error', message })
        stopping = true
        if (child.connected) child.send(drain ? 'finish' : 'stop')
        deadline = setTimeout(() => child.kill('SIGKILL'), drain ? 12000 : 3000)
      }
      ws.once('close', () => stop())
      ws.on('message', (data, binary) => {
        if (stopping) return
        if (!binary && data.toString() === 'stop') return stop(undefined, true)
        if (!binary || !ready || !child.connected || pending >= 4) return stop('Capture interrupted. Please retry.')
        pending++
        child.send(data)
      })
      child.on('message', (event: Update) => {
        if (event.type === 'ready') {
          if (stopping || ready) return
          ready = true
          clearTimeout(expiry)
          expiry = setTimeout(() => stop('Camera session timed out. Start a fresh take.'), 60000)
        }
        if (event.type === 'accepted' || event.type === 'skipped') pending--
        if (event.type === 'error' && !stopping) return stop(event.message)
        if (event.type !== 'closed') send(event)
      })
      const crash = 'Could not run SmartSpectra. Check the native SDK installation and retry.'
      child.on('error', () => stop(crash))
      child.once('close', code => {
        clearTimeout(expiry)
        clearTimeout(deadline)
        inUse = false
        send(stopping && code === 0 ? { type: 'closed' } : { type: 'error', message: crash })
        ws.close()
      })
    })
  })
}
