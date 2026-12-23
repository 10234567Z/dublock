import type { LipSample, TrackingLog } from '../domain/model.ts'

export type Reading = { type: 'reading'; t: number; sample: LipSample | null }
/** Fixed guidance only. A blocking status may arrive without a landmark packet. */
export type Guidance = { type: 'guidance'; message: string; blocked: boolean; t?: number }
export type Update = Reading | Guidance | { type: 'ready' | 'closed' | 'accepted' | 'skipped' }
  | { type: 'error'; message: string }
  | { type: 'summary'; native: NonNullable<TrackingLog['native']> }
export const header = 12
export const maxPacket = header + 640 * 640 * 4

/** A fixed-width header followed by one tightly packed RGBA frame. No filenames or sound. */
export function pack(image: ImageData, t: number) {
  const bytes = new Uint8Array(header + image.data.byteLength)
  const view = new DataView(bytes.buffer)
  view.setFloat64(0, t, true)
  view.setUint16(8, image.width, true)
  view.setUint16(10, image.height, true)
  bytes.set(image.data, header)
  return bytes
}

export function unpack(bytes: Uint8Array) {
  if (bytes.byteLength < header) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, header)
  const t = view.getFloat64(0, true)
  const width = view.getUint16(8, true), height = view.getUint16(10, true)
  if (!(t >= -30000 && t <= 60000) || width < 80 || height < 80 ||
      width > 640 || height > 640 || width * height * 4 + header !== bytes.byteLength) return null
  return { width, height, t, rgba: bytes.subarray(header) }
}
