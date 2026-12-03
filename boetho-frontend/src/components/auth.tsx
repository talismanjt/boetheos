import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, Monitor, Terminal, Zap } from 'lucide-react'
import type { Desktop, Session } from '../model'
import { errorText } from '../model'
import { Brand } from './brand'
import { Button } from './ui/button'

export function AuthScreen({
  desktop,
  onSignIn,
  initialError,
  onOpenBackend,
}: {
  desktop: Desktop
  onSignIn: (session: Session) => void
  initialError?: string
  onOpenBackend: () => void
}) {
  const [isRegistering, setRegistering] = useState(false)
  const [isVisible, setVisible] = useState(false)
  const [isBusy, setBusy] = useState(false)
  const [error, setError] = useState(initialError ?? '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '')
    const password = String(form.get('password') ?? '')
    const passwordConfirmation = String(form.get('password_confirmation') ?? '')

    setError('')
    if (isRegistering && password !== passwordConfirmation) {
      setError('The passwords must match.')
      return
    }

    setBusy(true)
    try {
      const body = isRegistering
        ? { name: form.get('name'), email, password, password_confirmation: passwordConfirmation }
        : { email, password }
      const session = await desktop.request<Session>(
        isRegistering ? '/api/auth/register' : '/api/auth/login',
        { method: 'POST', body },
      )
      onSignIn(session)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-intro">
        <Brand large />
        <div className="auth-copy">
          <div className="auth-mark" aria-hidden="true"><Terminal size={27} /></div>
          <h1>Your local apps.<br />One workspace.</h1>
          <p>Start your development stack, see what’s running, and follow its logs from one window.</p>
          <div className="auth-feature"><Zap size={16} /> Start your stack with one click</div>
          <div className="auth-feature"><Monitor size={16} /> See application status and logs</div>
        </div>
      </div>
      <main className="auth-content">
        <div className="auth-mobile-brand"><Brand /></div>
        <section className="auth-form-panel" aria-labelledby="auth-heading">
          <h2 id="auth-heading">{isRegistering ? 'Create an account' : 'Sign in to Boetho'}</h2>
          <p>{isRegistering ? 'Set up your account to save your workspaces.' : 'Sign in to open your development workspaces.'}</p>
          <form className="form-grid" onSubmit={submit}>
            {isRegistering && <label>Name<input name="name" autoComplete="name" maxLength={120} required /></label>}
            <label>Email<input name="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} required /></label>
            <label>Password
              <span className="password-field">
                <input
                  name="password"
                  type={isVisible ? 'text' : 'password'}
                  autoComplete={isRegistering ? 'new-password' : 'current-password'}
                  minLength={isRegistering ? 8 : undefined}
                  required
                />
                <Button type="button" variant="ghost" size="icon" aria-label={isVisible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!isVisible)}>
                  {isVisible ? <EyeOff /> : <Eye />}
                </Button>
              </span>
            </label>
            {isRegistering && <label>Confirm password<input name="password_confirmation" type={isVisible ? 'text' : 'password'} autoComplete="new-password" minLength={8} required /></label>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <Button type="submit" disabled={isBusy} className="auth-submit">
              {isBusy ? 'Please wait…' : isRegistering ? 'Create account' : 'Sign in'}
              <ArrowRight />
            </Button>
          </form>
          <div className="auth-switch">
            {isRegistering ? 'Already have an account?' : 'New to Boetho?'}
            <button type="button" disabled={isBusy} onClick={() => { setRegistering(!isRegistering); setError('') }}>
              {isRegistering ? 'Sign in' : 'Create an account'}
            </button>
          </div>
          <Button type="button" variant="ghost" onClick={onOpenBackend}>Manage Boetho backend</Button>
        </section>
      </main>
    </div>
  )
}
