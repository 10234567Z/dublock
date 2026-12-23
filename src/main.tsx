import { createRoot } from 'react-dom/client'
import { StrictMode, useState } from 'react'
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './ui/base.css'
import { Home, type Session } from './Home'
import { Studio } from './studio/Studio'

function App() {
  const [session, setSession] = useState<Session>()
  function switchTo(next?: Session) {
    setSession(next)
    window.scrollTo(0, 0)
  }
  return session ? <Studio session={session} leave={() => switchTo()} /> : <Home start={switchTo} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
