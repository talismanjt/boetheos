import { useEffect, useState } from 'react'
import { AuthScreen } from './components/auth'
import { Brand } from './components/brand'
import { BackendServicePanel } from './components/backend-service'
import { WorkspaceScreen } from './components/workspace'
import type { Session, User } from './model'
import { errorText } from './model'

const desktop = window.boetho

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('boetho.theme') === 'light' ? 'light' : 'dark')
  const [session, setSession] = useState<Session>()
  const [restoring, setRestoring] = useState(Boolean(sessionStorage.getItem('boetho.session')))
  const [error, setError] = useState('')
  const [backendOpen, setBackendOpen] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('boetho.theme', theme)
  }, [theme])

  useEffect(() => {
    const token = sessionStorage.getItem('boetho.session')
    if (!token || !desktop) return
    let active = true
    void desktop.request<{ user: User }>('/api/auth/me', { token })
      .then(({ user }) => { if (active) setSession({ token, user }) })
      .catch((failure: unknown) => {
        if (!active) return
        sessionStorage.removeItem('boetho.session')
        setError(errorText(failure))
      })
      .finally(() => { if (active) setRestoring(false) })
    return () => { active = false }
  }, [])

  function signIn(authenticated: Session) {
    sessionStorage.setItem('boetho.session', authenticated.token)
    setSession(authenticated)
    setError('')
  }

  function signOut() {
    sessionStorage.removeItem('boetho.session')
    setSession(undefined)
  }

  if (!desktop || restoring) {
    return (
      <main className="desktop-message">
        <Brand large />
        <p role="status">{desktop ? 'Restoring your session…' : 'Open Boetheos in the desktop app to manage local applications.'}</p>
      </main>
    )
  }

  return (
    <>
      {session
        ? <WorkspaceScreen desktop={desktop} session={session} theme={theme} onThemeChange={() => setTheme(theme === 'dark' ? 'light' : 'dark')} onSignOut={signOut} onOpenBackend={() => setBackendOpen(true)} />
        : <AuthScreen desktop={desktop} onSignIn={signIn} initialError={error} onOpenBackend={() => setBackendOpen(true)} />}
      {backendOpen && <BackendServicePanel desktop={desktop} onClose={() => setBackendOpen(false)} />}
    </>
  )
}
