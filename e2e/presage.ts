import { expect, type Page } from '@playwright/test'
import type { Update } from '../src/tracking/wire'

type Pass = {
  openings: Map<number, number>
  summary?: Extract<Update, { type: 'summary' }>['native']
  accepted: number
  closed: boolean
}

export function observePasses(page: Page) {
  const passes: Pass[] = []
  page.on('websocket', socket => {
    if (!socket.url().endsWith('/api/track')) return
    const pass: Pass = { openings: new Map(), accepted: 0, closed: false }
    passes.push(pass)
    socket.on('framereceived', ({ payload }) => {
      const event: Update = JSON.parse(String(payload))
      switch (event.type) {
        case 'accepted': pass.accepted++; break
        case 'summary': pass.summary = event.native; break
        case 'closed': pass.closed = true; break
        case 'reading':
          // A later validation result can retract a reading during native drain.
          if (event.sample) pass.openings.set(event.t, event.sample.open)
          else pass.openings.delete(event.t)
      }
    })
  })
  return passes
}

export async function checkPass(page: Page, pass: Pass, index: number) {
  const counters = page.locator('.counters').nth(index)
  const value = (label: string) => counters.getByText(label, { exact: true }).locator('+ dd')
  expect(pass.closed, 'Expected a drained SmartSpectra session').toBe(true)
  const sdk = pass.summary!
  expect(sdk, 'Missing native summary').toBeDefined()
  expect(sdk.version).toBe('3.5.0')
  expect(sdk.accepted).toBe(pass.accepted)
  expect(sdk.points).toBeGreaterThanOrEqual(468)
  expect(sdk.landmarks).toBeGreaterThanOrEqual(sdk.mapped)
  expect(sdk.mapped).toBeGreaterThanOrEqual(pass.openings.size)
  await expect(value('Matched timestamps')).toHaveText(String(sdk.mapped))
  await expect(value('Largest mesh')).toHaveText(`${sdk.points} pts`)
  await expect(value('Usable observations')).toHaveText(String(pass.openings.size))
  return value
}
