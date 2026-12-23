import type { InputAudioTrack, InputVideoTrack } from 'mediabunny'

export class PresentationError extends Error {
  constructor(message = 'This video may contain hidden frames or unsupported edits. Re-encode just the visible section as a new MP4, then import it.') {
    super(message)
  }
}

type Range = { start: number, end: number }
type Box = Range & { name: string, data: DataView }

function unique(boxes: Box[], name: string) {
  const matches = boxes.filter(box => box.name === name)
  if (matches.length > 1) throw new PresentationError()
  return matches[0] as Box | undefined
}

// Mediabunny applies the first edit's offset but doesn't expose its duration
// or later edits. Read only box prefixes along moov/trak/{mdia,edts}.
async function trackEdit(file: Blob, selected: InputVideoTrack | InputAudioTrack, signal?: AbortSignal) {
  const { WEBM } = await import('mediabunny')
  if (await selected.input.getFormat() === WEBM) return
  const audio = selected.isAudioTrack()
  const handlerType = audio ? 0x736f756e : 0x76696465 // soun / vide
  let budget = 256
  async function children(parent: Range, stopAtMovie = false) {
    const boxes: Box[] = []
    for (let pos = parent.start; pos < parent.end;) {
      signal?.throwIfAborted()
      if (--budget < 0 || parent.end - pos < 8) throw new PresentationError()
      const bytes = await file.slice(pos, Math.min(pos + 64, parent.end)).arrayBuffer()
      const header = new DataView(bytes)
      const name = String.fromCharCode(...new Uint8Array(bytes, 4, 4))
      const size = header.getUint32(0)
      const start = pos + (size === 1 ? 16 : 8)
      if (start > parent.end) throw new PresentationError()
      const end = size === 0 ? parent.end : pos + (size === 1 ? Number(header.getBigUint64(8)) : size)
      if (end < start || end > parent.end) throw new PresentationError()
      const data = new DataView(bytes, start - pos, Math.min(end, pos + bytes.byteLength) - start)
      boxes.push({ name, start, end, data })
      if (stopAtMovie && name === 'moov') break // remaining fragments may be numerous
      pos = end
    }
    return boxes
  }

  const movie = unique(await children({ start: 0, end: file.size }, true), 'moov')
  if (!movie) throw new PresentationError()
  const boxes = await children(movie)
  const tracks: Box[][] = []
  for (const track of boxes.filter(box => box.name === 'trak')) {
    const parts = await children(track)
    const media = unique(parts, 'mdia')
    if (!media) throw new PresentationError()
    const handler = unique(await children(media), 'hdlr')?.data
    if (!handler || handler.byteLength < 12) throw new PresentationError()
    if (handler.getUint32(8) === handlerType) tracks.push(parts)
  }
  // Mediabunny numbers tracks separately for each handler type.
  const candidates = await (audio ? selected.input.getAudioTracks() : selected.input.getVideoTracks())
  const parts = tracks[selected.number - 1]
  if (!parts || tracks.length !== candidates.length) throw new PresentationError()
  const edits = unique(parts, 'edts')
  if (!edits) return
  const list = unique(await children(edits), 'elst')
  if (!list) return
  const header = unique(boxes, 'mvhd')?.data
  if (!header || header.byteLength < 16 || header.getUint8(0) > 1) throw new PresentationError()
  const scaleOffset = header.getUint8(0) ? 20 : 12
  if (header.byteLength < scaleOffset + 4) throw new PresentationError()
  const scale = header.getUint32(scaleOffset)
  const { data } = list
  if (!scale || data.byteLength < 8 || data.getUint8(0) > 1) throw new PresentationError()
  const wide = data.getUint8(0) === 1
  const stride = wide ? 20 : 12
  const count = data.getUint32(4)
  if (count < 1 || count > 2 || list.end - list.start !== 8 + count * stride) throw new PresentationError()
  let delay = 0
  for (let i = 0; i < count; i++) {
    const pos = 8 + i * stride
    const duration = wide ? Number(data.getBigUint64(pos)) : data.getUint32(pos)
    const time = wide ? Number(data.getBigInt64(pos + 8)) : data.getInt32(pos + 4)
    if (!Number.isSafeInteger(duration) || !Number.isSafeInteger(time)
      || data.getUint32(pos + stride - 4) !== 0x10000) throw new PresentationError()
    if (i === count - 1) {
      if (time < 0 || !duration) throw new PresentationError()
      // The demuxer has already subtracted media_time (including codec
      // pre-roll) and added any empty leading edit rounded to track ticks.
      const rate = await selected.getTimeResolution()
      const ticks = Math.round(delay / scale * rate)
      if (!(rate > 0) || !Number.isSafeInteger(ticks)) throw new PresentationError()
      const start = ticks / rate
      return { start, end: start + duration / scale, scale, rate }
    }
    if (time !== -1) throw new PresentationError()
    delay = duration
  }
}

export async function audioPresentation(file: Blob, audio: InputAudioTrack, signal?: AbortSignal): Promise<Range | undefined> {
  try {
    return await trackEdit(file, audio, signal)
  } catch (error) {
    if (!(error instanceof PresentationError)) throw error
    throw new PresentationError('This take has unsupported audio edits. Re-encode just the section you want to keep as a new MP4.')
  }
}

export async function checkPresentation(file: Blob, video: InputVideoTrack, signal?: AbortSignal) {
  const edit = await trackEdit(file, video, signal)
  if (!edit) return

  const { EncodedPacketSink } = await import('mediabunny')
  const { rate, start, end } = edit
  const sink = new EncodedPacketSink(video)
  const before = await sink.getPacket(start - 1 / rate, { metadataOnly: true })
  const last = await sink.getPacket(Infinity, { metadataOnly: true })
  // Allow duration rounding by at most one movie tick (capped at 1 ms),
  // never a whole packet starting at or beyond the edit boundary.
  if (before || !last || last.timestamp >= end - 1e-9
    || last.timestamp + last.duration > end + Math.min(0.001, 1 / edit.scale) + 1e-9) {
    throw new PresentationError()
  }
}
