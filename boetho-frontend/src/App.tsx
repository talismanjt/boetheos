import { useEffect, useState } from 'react'
import { Brand } from './components/brand'
import { BackendServicePanel } from './components/backend-service'
import { WorkspaceScreen } from './components/workspace'

const desktop = window.boetho

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('boetho.theme') === 'light' ? 'light' : 'dark')
  const [backendOpen, setBackendOpen] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('boetho.theme', theme)
  }, [theme])

  useEffect(() => {
    if (desktop) sessionStorage.removeItem('boetho.session')
  }, [])

  if (!desktop) {
    return (
      <main className="desktop-message">
        <Brand large />
        <p role="status">Open Boetheos in the desktop app to manage local services.</p>
      </main>
    )
  }

  return (
    <>
      <WorkspaceScreen desktop={desktop} theme={theme} onThemeChange={() => setTheme(theme === 'dark' ? 'light' : 'dark')} onOpenBackend={() => setBackendOpen(true)} />
      {backendOpen && <BackendServicePanel desktop={desktop} onClose={() => setBackendOpen(false)} />}
    </>
  )
}
