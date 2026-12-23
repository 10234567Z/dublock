import { frameIndex, stepFrame } from '../domain/frames'
import type { Shot } from '../media/clip'

type Props = {
  shot: Shot
  time: number
  seek: (ms: number) => void
  timeline?: boolean
  disabled: boolean
}

/** Pointer scrubbing stays continuous. Arrow keys walk the decoded frames,
 * including frames without a lip reading and variable-rate camera footage. */
export function Seek({ shot, time, seek, timeline, disabled }: Props) {
  const { duration, frameTimes } = shot
  const frame = frameIndex(frameTimes, time) + 1
  const position = `Frame ${frame} of ${frameTimes.length}, ${(time / 1000).toFixed(3)} seconds`
  return <input className={timeline ? 'scrub' : undefined} type="range"
    aria-label={timeline ? 'Seek shot' : 'Scrub picture'} aria-valuetext={position}
    title={`${position} · Arrow keys step one frame`} min={0} max={duration} step={1}
    style={timeline ? undefined : { backgroundSize: `${100 * time / duration}% 4px, 100% 4px` }}
    disabled={disabled} value={Math.round(time)} onChange={e => seek(e.currentTarget.valueAsNumber)}
    onKeyDown={e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
      const direction = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
      if (!direction) return
      e.preventDefault()
      seek(stepFrame(frameTimes, time, direction, duration))
    }} />
}
