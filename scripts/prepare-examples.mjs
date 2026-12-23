// Prepare the public SpeakingFaces examples from the extracted CC BY 4.0 archives.
// Usage: node scripts/prepare-examples.mjs /path/to/extracted/archives
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2]
if (!root) throw new Error('Provide a directory containing sub_129_ia and sub_111_ia.')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
for (const [slug, id, cmd, pos, trim] of [
  ['line', 129, 153, [1, 2], 18],
  ['pace', 111, 142, [2, 2], 0],
]) {
  const dest = join('public', 'examples', slug)
  mkdirSync(dest, { recursive: true })
  for (const trial of [1, 2]) {
    const dir = join(root, `sub_${id}_ia`, `trial_${trial}`)
    const prefix = [id, trial, 2, pos[trial - 1], cmd].join('_')
    const rgb = join(dir, 'rgb_image_cmd', `${prefix}_%d_2.png`)
    const wav = join(dir, 'mic1_audio_cmd_trim', `${prefix}_1.wav`)
    // Preserve the natural timing difference. Remove the same number of
    // leading frames (and corresponding 44.1 kHz samples) from both readings.
    const sound = trial === 1 ? [] : ['-i', wav, '-af',
      `atrim=start_sample=${trim * 1575},asetpts=PTS-STARTPTS,volume=5dB`, '-c:a', 'aac', '-b:a', '160k']
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-framerate', '28', '-start_number', `${trim + 1}`,
      '-i', rgb, ...sound, '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p',
      '-video_track_timescale', '28000', '-movflags', '+faststart',
      join(dest, trial === 1 ? 'shot.mp4' : 'take.mp4')])
  }
}
