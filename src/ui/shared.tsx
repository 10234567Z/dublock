import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { LoaderCircle, X } from 'lucide-react'

export const base = import.meta.env.BASE_URL
export const repo = 'https://github.com/10234567Z/dublock'

export function Brand() {
  return <span className="brand"><img src={`${base}mark.svg`} alt="" width="35" height="35" />DubLock</span>
}

export function Dialog({ title, close, children, className = '' }: {
  title: string; close: () => void; children: ReactNode; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  // Close while still mounted so the browser can restore the opener's focus.
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog aria-labelledby={id} className={`sheet ${className}`} ref={ref}
    onCancel={event => { event.preventDefault(); close() }}>
    <div className="sheet-head">
      <h2 id={id}>{title}</h2>
      <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X /></button>
    </div>
    {children}
  </dialog>
}

export function Progress({ text, value, cancel }: { text: string; value: number; cancel: () => void }) {
  return <Dialog title={text} close={cancel} className="busy">
    <div className="progress"><LoaderCircle className="spin" />
      <progress aria-label={text} value={value} max={1} />
      <span className="mono">{Math.round(value * 100)}%</span>
    </div>
    <p>Keep this tab open. Your media stays on this device.</p>
    <button type="button" onClick={cancel} className="btn secondary">Cancel</button>
  </Dialog>
}

export function Notice({ message, clear }: { message: string; clear: () => void }) {
  return <div role="alert" className="notice">
    <span>{message}</span>
    <button type="button" className="icon-btn" aria-label="Dismiss" onClick={clear}><X /></button>
  </div>
}

export function describe(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return ''
  return error instanceof Error && error.message.length < 220 ? error.message :
    'This clip could not be processed. Try a short H.264 MP4 with one clear face.'
}

export function download(data: Blob, name: string) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(data)
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
