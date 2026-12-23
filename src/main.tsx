import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { StrictMode, useEffect, useState } from 'react'
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './ui/base.css'
import { Home, type Session } from './Home'
import { Studio } from './studio/Studio'

function App() {
  const [session, setSession] = useState<Session>()
  const [visit, setVisit] = useState(0)
  useEffect(() => {
    // A history traversal can restore the entire page from the back/forward cache.
    // Reset pending files and camera previews as well as any open studio.
    const clear = () => flushSync(() => {
      setSession(undefined)
      setVisit(key => key + 1)
    })
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [])
  function switchTo(next?: Session) {
    setSession(next)
    window.scrollTo(0, 0)
  }
  return session ? <Studio session={session} leave={() => switchTo()}
    setTakes={takes => setSession(current => current && { ...current, takes })} /> : <Home key={visit} start={switchTo} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
