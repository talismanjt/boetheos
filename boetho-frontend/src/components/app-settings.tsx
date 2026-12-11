import { useEffect, useState } from 'react'
import type { FormEvent, Ref } from 'react'
import { Moon, Sun } from 'lucide-react'
import { errorText } from '../model'
import type { Desktop } from '../model'
import { Button } from './ui/button'

type TerminalSettings = Awaited<ReturnType<Desktop['getTerminalSettings']>>

export function AppSettings({ desktop, headingRef, theme, onThemeChange }: {
  desktop: Desktop
  headingRef: Ref<HTMLHeadingElement>
  theme: 'dark' | 'light'
  onThemeChange: () => void
}) {
  const [settings, setSettings] = useState<TerminalSettings>()
  const [profile, setProfile] = useState('')
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()

  useEffect(() => {
    let active = true
    void desktop.getTerminalSettings().then((value) => {
      if (!active) return
      setSettings(value)
      setProfile(value.profile)
    }).catch((error: unknown) => {
      if (active) setMessage({ text: errorText(error), error: true })
    })
    return () => { active = false }
  }, [desktop, retry])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!settings || saving || profile === settings.profile) return
    setSaving(true)
    setMessage(undefined)
    try {
      await desktop.setTerminalProfile(profile)
      setSettings({ ...settings, profile })
      setMessage({ text: 'Terminal preference saved.' })
    } catch (error) {
      setMessage({ text: errorText(error), error: true })
    } finally {
      setSaving(false)
    }
  }

  return <>
    <div className="page-heading">
      <div><h1 ref={headingRef} tabIndex={-1}>App settings</h1><p>Manage the appearance and terminal used by Boetheos.</p></div>
    </div>
    <div className="app-settings-panels">
      <section className="panel app-settings-panel" aria-labelledby="appearance-settings-heading">
        <div className="settings-row">
          <div><h2 id="appearance-settings-heading">Appearance</h2><p>The {theme} theme is active.</p></div>
          <Button variant="outline" onClick={onThemeChange}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}</Button>
        </div>
      </section>
      <section className="panel app-settings-panel" aria-labelledby="terminal-settings-heading">
        <h2 id="terminal-settings-heading">Terminal</h2>
        <p id="terminal-settings-help">The chosen terminal opens in the service’s project folder.</p>
        {settings ? <form className="app-settings-terminal-form" onSubmit={(event) => void save(event)}>
          <label htmlFor="terminal-profile">Terminal app</label>
          <div>
            <select id="terminal-profile" value={profile} disabled={saving} aria-describedby="terminal-settings-help"
              onChange={(event) => { setProfile(event.target.value); setMessage(undefined) }}>
              {settings.profiles.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
            <Button type="submit" disabled={saving || !profile || profile === settings.profile}>{saving ? 'Saving…' : 'Save terminal'}</Button>
          </div>
        </form> : !message ? <p role="status">Loading terminal preferences…</p> :
          <Button variant="outline" onClick={() => { setMessage(undefined); setRetry((current) => current + 1) }}>Retry</Button>}
        {message && <p className={message.error ? 'form-error app-settings-feedback' : 'app-settings-feedback'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      </section>
    </div>
  </>
}
