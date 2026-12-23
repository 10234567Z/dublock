// Check the compressed picture packet by packet, without decoding, re-encoding
// or reading an audio payload. Run with zero arguments for the published pair.
import { createHash } from 'node:crypto'
import { EncodedPacketSink, FilePathSource, Input, MP4, QTFF, WEBM } from 'mediabunny'

async function inspect(path) {
  const input = new Input({ source: new FilePathSource(path), formats: [MP4, QTFF, WEBM] })
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw new Error('No picture track found.')
    const packets = []
    const stream = createHash('sha256')
    for await (const packet of new EncodedPacketSink(video).packets()) {
      stream.update(packet.data)
      packets.push(createHash('sha256').update(packet.data).digest('hex'))
    }
    const audio = await Promise.all((await input.getAudioTracks()).map(track => track.getCodec()))
    return { codec: await video.getCodec(), packets, hash: stream.digest('hex'), audio }
  } finally {
    input.dispose()
  }
}

const targets = process.argv.slice(2)
if (targets.length && targets.length !== 2) throw new Error('Use: npm run check:export -- shot.mp4 export.mp4')
if (!targets.length) targets.push('public/examples/line/shot.mp4', 'public/examples/line/corrected.mp4')
const [original, saved] = await Promise.all(targets.map(inspect))
for (const [i, media] of [original, saved].entries()) {
  console.log(`${i ? 'Export' : 'Source'} · ${media.codec} · ${media.packets.length} packets · audio: ${media.audio.join(', ') || 'none'}`)
  console.log(`Video SHA-256: ${media.hash}`)
}
const count = Math.max(original.packets.length, saved.packets.length)
const equal = original.packets.filter((hash, i) => hash === saved.packets[i]).length
console.log(`${equal} of ${count} compressed picture packets match in decode order.`)
if (!count || equal !== count || original.codec !== saved.codec || saved.audio.length !== 1 || saved.audio[0] !== 'aac') {
  process.exitCode = 1
}
