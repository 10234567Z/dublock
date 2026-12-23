import { useCallback, useEffect, useRef, useState } from 'react'
import { activeShift, type Take } from '../domain/take.ts'
import { seekSeconds } from '../domain/frames.ts'
import type { Shot } from './clip.ts'
import { shiftPcm } from './export.ts'
import { useLocalVideo } from './useLocalVideo.ts'

/** Picture is always muted. One Web Audio source per play or A/B switch. */
export function usePlayback(shot: Shot, take: Take | undefined, report: (message: string) => void) {
  const video = useRef<HTMLVideoElement>(null)
  const context = useRef<AudioContext | null>(null)
  const source = useRef<AudioBufferSourceNode | null>(null)
  const running = useRef(false)
  const request = useRef(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  useLocalVideo(video, shot.file)
  const shift = activeShift(take)
  const pcm = take?.pcm

  const mute = useCallback(() => {
    source.current?.stop()
    source.current?.disconnect()
    source.current = null
  }, [])
  const position = useCallback(() =>
    Math.min(shot.duration, Math.max(0, ((video.current?.currentTime ?? 0) - shot.start) * 1000)), [shot])
  const pause = useCallback(() => {
    request.current++
    video.current?.pause()
    if (running.current) setTime(video.current?.ended ? shot.duration : position())
    running.current = false
    mute()
    setPlaying(false)
  }, [mute, position, shot.duration])
  const sound = useCallback(() => {
    mute()
    const ctx = context.current
    const el = video.current
    if (!ctx || !pcm || !running.current || !el || el.paused || el.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return
    const { samples, sampleRate } = shiftPcm(pcm, shift, shot.duration)
    const buffer = ctx.createBuffer(1, samples.length, sampleRate)
    buffer.getChannelData(0).set(samples)
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.connect(ctx.destination)
    node.start(0, position() / 1000)
    source.current = node
  }, [mute, pcm, position, shift, shot.duration])

  useEffect(() => {
    return () => {
      request.current++
      running.current = false
      mute()
      void context.current?.close()
      context.current = null
    }
  }, [shot, mute])
  useEffect(() => {
    const el = video.current!
    const end = () => { if (el.ended) { setTime(shot.duration); pause() } }
    const handlePause = () => {
      // A queued pause from a previous play can arrive after a fast restart.
      if (el.paused && running.current) pause()
    }
    el.addEventListener('ended', end)
    el.addEventListener('pause', handlePause)
    el.addEventListener('playing', sound)
    el.addEventListener('waiting', mute)
    sound()
    return () => {
      el.removeEventListener('ended', end)
      el.removeEventListener('pause', handlePause)
      el.removeEventListener('playing', sound)
      el.removeEventListener('waiting', mute)
    }
  }, [mute, pause, position, shot, sound])
  useEffect(() => {
    if (!playing) return
    let frame: number
    let last = position(), changed = performance.now(), retried = false
    const tick = () => {
      if (!running.current) return
      const el = video.current!
      const t = position()
      setTime(t)
      if (t >= shot.duration) return pause()
      const now = performance.now()
      if (t !== last || el.paused) {
        changed = now
        last = t
      } else if (now - changed > (retried ? 2000 : 350)) {
        // Rapid pause/play can strand a fully buffered local file at
        // HAVE_CURRENT_DATA. Re-prime the decoder once at the frozen time.
        // The new 'playing' event restarts the voice at that same position.
        if (retried) {
          pause()
          report('Picture playback stalled. Retry or use an H.264 MP4.')
          return
        }
        mute()
        el.currentTime = el.currentTime
        changed = now
        retried = true
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, position, pause, shot, report, mute])

  const seek = useCallback((ms: number) => {
    pause()
    const t = Math.max(0, Math.min(ms, shot.duration))
    if (video.current) video.current.currentTime = seekSeconds(shot.start, t)
    setTime(t)
  }, [pause, shot])
  const play = useCallback(async (from?: number) => {
    const el = video.current
    if (!el) return
    if (from !== undefined) seek(from)
    else if (position() >= shot.duration - 40 || el.currentTime < shot.start) seek(0)
    const id = ++request.current
    running.current = true
    setPlaying(true)
    try {
      if (pcm) {
        context.current ??= new AudioContext({ latencyHint: 'interactive' })
        if (context.current.state !== 'running') await context.current.resume()
      }
      if (id === request.current) await el.play()
    } catch {
      if (id !== request.current) return
      pause()
      report('Playback failed. Check your audio device or try an H.264 MP4.')
    }
  }, [pause, pcm, position, report, seek, shot])
  const toggle = useCallback(() => { if (running.current) pause(); else void play() }, [pause, play])

  return { video, playing, time, pause, play, toggle, seek }
}
