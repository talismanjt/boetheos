import { useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { Check, FolderOpen, Moon, Sun } from 'lucide-react'
import { errorText } from '../model'
import type { Desktop, TerminalSettings } from '../model'
import { Button } from './ui/button'
import { editors, preferredEditor } from './tools/favorites'

export type Navigation = 'sidebar' | 'island'

export function AppSettings({ desktop, headingRef, theme, onThemeChange, navigation, onNavigation }: {
  desktop: Desktop
  headingRef: Ref<HTMLHeadingElement>
  theme: 'dark' | 'light'
  onThemeChange: () => void
  navigation: Navigation
  onNavigation: (value: Navigation) => void
}) {
  const [settings, setSettings] = useState<TerminalSettings>()
  const [retry, setRetry] = useState(0)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const chooseButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    void desktop.getTerminalSettings().then((value) => {
      if (!active) return
      setSettings(value)
    }).catch((error: unknown) => {
      if (active) setMessage({ text: errorText(error), error: true })
    })
    return () => { active = false }
  }, [desktop, retry])

  async function changeTerminal(reset: boolean) {
    if (!settings?.available || pending) return
    setPending(true)
    setMessage(undefined)
    try {
      const preference = await (reset ? desktop.resetTerminal() : desktop.chooseTerminal())
      if (preference) {
        setSettings(preference)
        setMessage({ text: reset ? 'Default terminal restored.' : 'Terminal preference saved.' })
      }
    } catch (error) {
      setMessage({ text: errorText(error), error: true })
    } finally {
      setPending(false)
      requestAnimationFrame(() => chooseButton.current?.focus())
    }
  }

  return <>
    <div className="page-heading">
      <div><h1 ref={headingRef} tabIndex={-1}>App settings</h1><p>Customize Boetheos on this device.</p></div>
    </div>
    <div className="app-settings-panels">
      <section className="panel app-settings-panel" aria-labelledby="appearance-settings-heading">
        <div className="settings-row">
          <div><h2 id="appearance-settings-heading">Appearance</h2><p>Using the {theme} theme.</p></div>
          <Button variant="outline" onClick={onThemeChange}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}</Button>
        </div>
        <fieldset className="layout-choice">
          <legend>Navigation</legend>
          {(['sidebar', 'island'] as const).map(value => (
            <label key={value} data-layout={value}>
              <input type="radio" name="navigation" value={value} checked={navigation === value}
                aria-label={value === 'sidebar' ? 'Sidebar' : 'Island'} onChange={() => onNavigation(value)} />
              <span className="layout-preview" aria-hidden="true"><i /><i /><i /></span>
              <strong>{value === 'sidebar' ? 'Sidebar' : 'Island'}{navigation === value && <Check size={16} />}</strong>
              <span>{value === 'sidebar' ? 'Keep modules on the left.' : 'Float modules above your work.'}</span>
            </label>
          ))}
        </fieldset>
      </section>
      <section className="panel app-settings-panel" aria-labelledby="terminal-settings-heading">
        <h2 id="terminal-settings-heading">External terminal</h2>
        <p id="terminal-settings-help">Boetheos sends the service’s project folder to the selected app.</p>
        {settings ? settings.available ? <div className="app-settings-terminal">
          <div className="app-settings-terminal-choice">
            <strong>{settings.label || 'Default terminal'}</strong>
            {settings.application && <p className="app-settings-terminal-path">{settings.application}</p>}
          </div>
          <div className="app-settings-terminal-actions">
            <Button ref={chooseButton} disabled={pending} onClick={() => void changeTerminal(false)} aria-describedby="terminal-settings-help">
              <FolderOpen />Choose terminal app
            </Button>
            {!settings.isDefault && <Button variant="outline" disabled={pending} onClick={() => void changeTerminal(true)}>Use default terminal</Button>}
          </div>
        </div> : <p>Terminal selection is available on macOS and Windows.</p> : !message ? <p role="status">Loading terminal preferences…</p> :
          <Button variant="outline" onClick={() => { setMessage(undefined); setRetry((current) => current + 1) }}>Retry</Button>}
        {message && <p className={message.error ? 'form-error app-settings-feedback' : 'app-settings-feedback'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      </section>
      <section className="panel app-settings-panel">
        <label>Editor for log links
          <select defaultValue={preferredEditor()} onChange={event => localStorage.setItem('boetho.editor', event.target.value)}>
            {Object.entries(editors).map(([id, name]) => <option key={id} value={id}>{name} ({id})</option>)}
          </select>
        </label>
        <p>Install the editor’s command on your PATH to open files at a specific line.</p>
      </section>
    </div>
  </>
}
