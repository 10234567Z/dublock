/** A single camera measurement. Time is in milliseconds on the clip clock.
 * Distances are divided by the distance between the outer eye corners.
 * Untracked time is a gap; never insert an artificial closed mouth.
 */
export interface LipSample {
  t: number
  open: number
  width: number
  /** Interleaved x,y in eye-distance units, relative to the centre of the mouth. */
  contour: number[]
  /** Mouth placement for the picture overlay only. Scale as a fraction of frame width. */
  anchor?: { x: number; y: number; scale: number; roll: number }
  /** Explicit tracking loss on either side, even across a very short interval. */
  gapBefore?: boolean
  gapAfter?: boolean
}

export type Sensor = 'presage' | 'mediapipe'

/** In-memory counters for inspecting one pass. No frames, coordinates or identifiers. */
export interface TrackingLog {
  frames: number
  usable: number
  camera?: {
    durationMs: number
    /** Browser callbacks, including setup and the count-in. No device identifiers. */
    callbacks: number
    /** Frames with timestamps too close to the previous camera callback sent for tracking. */
    rateLimited: number
    /** Usable shot samples that reached the browser before its end, excluding the count-in. */
    receivedByEnd: number
    /** Median time from the browser frame timestamp to a usable result during the performance. */
    medianDelayMs?: number
  }
  native?: {
    version: string
    accepted: number
    dropped: number
    landmarks: number
    mapped: number
    stable: number
    resets: number
    points: number
  }
}

export interface Match {
  /** Delay the recorded audio by this many milliseconds. Negative trims its start. */
  shiftMs: number
  /** Unitless similarity, never a probability. */
  score: number
  coverage: number
  verdict: 'match' | 'review' | 'unmeasured'
  reason: string
  windows: {
    startMs: number
    endMs: number
    shiftMs: number | null
    score: number
  }[]
}

export interface PcmTake {
  sampleRate: number
  /** Mono, linear PCM starting at the first VIDEO frame, padded or trimmed for pre-roll. */
  samples: Float32Array
}
