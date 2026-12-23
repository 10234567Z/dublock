import { useEffect, useRef, useState } from 'react'
import { describe } from './shared'

export function useJob() {
  const ref = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState<{ text: string; value: number }>()
  const [error, setError] = useState('')
  useEffect(() => () => { ref.current?.abort(); ref.current = null }, [])
  const run = async (task: (job: AbortController, show: (text: string, value: number) => void) => Promise<void>) => {
    if (ref.current) return
    const job = new AbortController()
    ref.current = job
    setError('')
    try {
      await task(job, (text, value) => {
        if (ref.current === job && !job.signal.aborted) setProgress({ text, value })
      })
    } catch (error) {
      if (ref.current === job) setError(describe(job.signal.aborted ? job.signal.reason : error))
    } finally {
      if (ref.current === job) {
        ref.current = null
        setProgress(undefined)
      }
    }
  }
  return { run, progress, cancel: () => ref.current?.abort(), error, setError }
}
