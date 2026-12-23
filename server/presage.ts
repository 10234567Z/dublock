import type { Guidance } from '../src/tracking/wire.ts'

export type PresageSample = {
  /** Capture time on the caller's timeline, in milliseconds (including pre-roll). */
  t: number
  /** The adapter expects capture-frame pixel coordinates in dense SDK mesh order. */
  points: { x: number; y: number }[]
  stable: boolean
  /** Tracking restarted; don't compare this set with the preceding face. */
  reset: boolean
}

/** One capture per worker. Await close before replacing the native session. */
export async function openPresage(
  apiKey: string,
  onSample: (event: PresageSample) => void,
  onError: (message: string) => void,
  onGuidance?: (update: Guidance) => void,
) {
  if (!apiKey.trim()) throw new Error('A Presage API key is required.')

  // Keep native loading in the capture process and paths out of IPC errors.
  const { createSession, startSession } = await import('./presage/session.ts').catch(() => {
    throw new Error('Could not load SmartSpectra. Check the installed native runtime and platform.')
  })
  return startSession(createSession(apiKey.trim()), onSample, onError, onGuidance)
}
