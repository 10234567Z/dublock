import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { outerLength, sampleAt } from '../domain/geometry'
import type { LipSample } from '../domain/model'
import { activeShift, type Take } from '../domain/take'
import type { Shot } from '../media/clip'
import type { Live } from '../media/capture'
import { ring } from '../ui/paths'

function Outline({ sample, stroke, dashed }: { sample: LipSample; stroke: number; dashed?: boolean }) {
  const d = ring(sample.contour.slice(0, outerLength), 100) + ring(sample.contour.slice(outerLength), 100)
  return <path d={d} stroke={dashed ? '#ff7045' : '#fffff5'} fill="none" strokeWidth={stroke}
    strokeDasharray={dashed ? `${stroke * 4.5} ${stroke * 1.8}` : undefined} vectorEffect="non-scaling-stroke" />
}

function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

type Props = { shot: Shot; time: number; pictureTime: number; live?: Live; take?: Take; zoom: boolean; children: ReactNode }

/** Preview only. Use one crop for the shot so a change in estimate cannot
 * move the camera. Position both measured contours in the picture's pose. */
export function Focus({ shot, time, pictureTime, live, take, zoom, children }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = viewport.current!
    const resize = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [])
  const { samples, width, height } = shot
  const crop = useMemo(() => {
    const x = median(samples.map(p => p.anchor!.x))
    const y = median(samples.map(p => p.anchor!.y))
    const scale = median(samples.map(p => p.anchor!.scale * p.width))
    const fit = Math.min(size.w / width, size.h / height)
    const projected = scale * width * fit
    const mag = Math.min(4.5, Math.max(1.35, Math.min(size.w * .36, size.h * .66) / projected))
    return { mag, transform: `translate(${(0.5 - x) * width * fit * mag}px, ${(0.5 - y) * height * fit * mag}px) scale(${mag})` }
  }, [samples, width, height, size])
  const picture = sampleAt(samples, pictureTime)
  const anchor = picture?.anchor
  const stroke = zoom ? 2.2 / crop.mag : 1.35
  const other = live ? !live.delayed && live.current : take && sampleAt(take.samples, time - activeShift(take))
  return <div className="viewport" ref={viewport}>
    <div className="framing" style={{ transform: zoom ? crop.transform : undefined }}>
      {children}
      {(zoom || live) && anchor && <svg aria-hidden="true" className="on-picture" viewBox={`0 0 ${width} ${height}`}>
        <g transform={`translate(${anchor.x * width} ${anchor.y * height}) rotate(${anchor.roll * 180 / Math.PI}) scale(${anchor.scale * width / 100})`}>
          <Outline sample={picture} stroke={stroke} />
          {other && <Outline sample={other} stroke={stroke} dashed />}
        </g>
      </svg>}
    </div>
  </div>
}
