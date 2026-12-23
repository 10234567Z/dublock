import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import sirv from 'sirv'
import { attachBridge, localHost } from './bridge.ts'
import { getKey } from './settings.ts'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? 4173)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Choose a PORT between 1024 and 65535.')
const key = getKey()
if (!dev && !existsSync('dist/index.html')) throw new Error('Run npm run build first.')
const app = dev ? (await (await import('vite')).createServer({
  server: {
    middlewareMode: true, hmr: false, cors: false,
    fs: { deny: ['.env', '.env.*', '**/*.pem', '**/*.crt', '**/.git/**', '**/.local/**'] },
  },
})).middlewares : sirv('dist', { etag: true })

const server = createServer((req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)')
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'")
  if (!localHost(req.headers.host, port) || !['GET', 'HEAD'].includes(req.method ?? '')) {
    res.writeHead(403).end()
    return
  }
  if (req.url === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ configured: Boolean(key) }))
    return
  }
  if (req.url === '/demo') {
    res.writeHead(308, { Location: '/demo/' }).end()
    return
  }
  app(req, res, () => { res.writeHead(404).end('Not found') })
})
attachBridge(server, port, key)
server.listen(port, '127.0.0.1', () => {
  console.log(`DubLock · http://127.0.0.1:${port} · SmartSpectra ${key ? 'key configured' : 'needs PRESAGE_API_KEY in .env.local'}`)
})
