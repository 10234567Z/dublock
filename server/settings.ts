import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

export function getKey() {
  const local = existsSync('.env.local') ? parseEnv(readFileSync('.env.local', 'utf8')) : {}
  return (process.env.PRESAGE_API_KEY ?? process.env.SMARTSPECTRA_API_KEY ??
    local.PRESAGE_API_KEY ?? local.SMARTSPECTRA_API_KEY ?? '').trim()
}
