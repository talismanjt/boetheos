import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { FileCog, Folder, Trash2 } from 'lucide-react'
import type { Workspace } from '../model'
import { errorText } from '../model'
import type { MigrationSetting, ServiceBridge } from '../workbench-model'
import { Modal } from './dialog'
import { Button } from './ui/button'

type MigrationBridge = Pick<ServiceBridge, 'getMigrations' | 'setMigration'>

function MigrationSettings({ desktop, workspace, busy, onSaving }: {
  desktop: MigrationBridge
  workspace: Workspace
  busy: boolean
  onSaving: (saving: boolean) => void
}) {
  const [settings, setSettings] = useState<MigrationSetting[]>()
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [feedback, setFeedback] = useState<{ id: number; text: string; error?: boolean }>()

  useEffect(() => {
    let active = true
    void desktop.getMigrations(workspace.id).then(
      rows => { if (active) setSettings(rows) },
      failure => { if (active) setLoadError(errorText(failure)) },
    )
    return () => { active = false }
  }, [desktop, workspace.id, attempt])

  async function save(id: number, start: boolean, git: boolean) {
    if (busy) return
    onSaving(true)
    setFeedback({ id, text: 'Saving migration settings…' })
    try {
      const saved = await desktop.setMigration(workspace.id, id, start, git)
      setSettings(rows => rows?.map(row => row.id === id ? saved : row))
      const accepted = saved.start === start && saved.git === git && !saved.review
      setFeedback({ id, text: accepted ? 'Migration settings saved.' : 'Migration settings unchanged.' })
      if (accepted && document.activeElement?.closest(`#migration-actions-${id}`)) {
        document.getElementById(`migration-start-${id}`)?.focus()
      }
    } catch (failure) {
      setFeedback({ id, error: true, text: errorText(failure) })
    } finally {
      onSaving(false)
    }
  }

  const backends = settings?.flatMap(setting => {
    const app = workspace.applications.find(item => item.id === setting.id)
    return app ? [{ app, setting }] : []
  })
  return <section className="migration-settings" aria-labelledby="migration-heading">
    <h3 id="migration-heading" tabIndex={-1}>Laravel migrations</h3>
    {loadError ? <>
      <p className="form-error" role="alert">Could not load migration settings. {loadError}</p>
      <Button size="sm" variant="outline" disabled={busy} onClick={event => {
        if (document.activeElement === event.currentTarget) document.getElementById('migration-heading')?.focus()
        setLoadError('')
        setAttempt(value => value + 1)
      }}>Retry</Button>
    </> : !backends ? <p role="status">Checking Laravel backends…</p>
      : !backends.length ? <p>No eligible Laravel servers in this workspace.</p>
      : <>
        <p id="migration-warning">Use only trusted branches and disposable databases. Project PHP can permanently change or delete data, even on other connections. Check for forwarded ports. Stopping may leave partial changes.</p>
        <p>Saving does not run migrations. The Git option applies only when Boetheos restarts an active backend after a successful switch.</p>
        {backends.map(({ app, setting: { id, start, git, review } }) => (
          <fieldset key={id} aria-describedby={review ? `migration-warning migration-paused-${id}` : 'migration-warning'}>
            <legend>{app.name}</legend>
            <code>{app.path}</code>
            {review && <p id={`migration-paused-${id}`} className="migration-paused">
              Migrations paused. {start || git ? 'Review and approve the database again or turn migrations off.' : 'Select a trigger to approve the database again.'}
            </p>}
            <label><input type="checkbox" role="switch" id={`migration-start-${id}`} checked={start}
              aria-disabled={busy} onChange={event => void save(id, event.target.checked, git)} />
              Before service starts<span className="sr-only"> for {app.name}</span>
            </label>
            <label><input type="checkbox" role="switch" checked={git}
              aria-disabled={busy} onChange={event => void save(id, start, event.target.checked)} />
              After a Git branch switch<span className="sr-only"> for {app.name}</span>
            </label>
            <div className="migration-actions" id={`migration-actions-${id}`}>
              {review && (start || git) && <Button variant="outline" size="sm"
                aria-disabled={busy} aria-label={`Review database for ${app.name}`} onClick={() => void save(id, start, git)}>Review database</Button>}
              {start && git && <Button variant="outline" size="sm" aria-disabled={busy}
                aria-label={`Turn off both triggers for ${app.name}`} onClick={() => void save(id, false, false)}>Turn off both</Button>}
            </div>
            <p role="status" aria-atomic="true" className={feedback?.id === id && feedback.error ? 'form-error' : undefined}>
              {feedback?.id === id && <><span className="sr-only">{app.name}: </span>{feedback.text}</>}
            </p>
          </fieldset>
        ))}
      </>}
  </section>
}

export function WorkspaceSettings({ desktop, workspace, onClose, onEnvironment, onRename, onDelete }: {
  desktop: MigrationBridge
  workspace: Workspace
  onClose: () => void
  onEnvironment: () => void
  onRename: (workspace: Workspace, name: string) => Promise<void>
  onDelete: (workspace: Workspace) => Promise<boolean>
}) {
  const [name, setName] = useState(workspace.name)
  const [confirming, setConfirming] = useState(false)
  const [workspaceBusy, setWorkspaceBusy] = useState(false)
  const [savingMigration, setSavingMigration] = useState(false)
  const busy = workspaceBusy || savingMigration
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (confirming) cancel.current?.focus()
  }, [confirming])

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !name.trim() || name.trim() === workspace.name) return
    setWorkspaceBusy(true)
    setError('')
    setSaved(false)
    try {
      await onRename(workspace, name.trim())
      setName(name.trim())
      setSaved(true)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setWorkspaceBusy(false)
    }
  }

  async function remove() {
    if (busy) return
    setWorkspaceBusy(true)
    setError('')
    try {
      if (await onDelete(workspace)) return
    } catch (failure) {
      setError(errorText(failure))
    }
    setWorkspaceBusy(false)
  }

  function cancelDelete() {
    setConfirming(false)
    setError('')
    requestAnimationFrame(() => deleteButton.current?.focus())
  }

  return (
    <Modal title={confirming ? 'Delete workspace?' : 'Workspace settings'} description={confirming
      ? `Boetheos will stop its running services in ${workspace.name} and remove the saved workspace and its services. Your project files stay on disk.`
      : `Configure ${workspace.name}.`} onClose={() => {
      if (!busy) {
        if (confirming) cancelDelete()
        else onClose()
      }
    }}>
      <div className="workspace-settings-path"><Folder aria-hidden="true" /><code>{workspace.path}</code></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {confirming ? (
        <div className="modal-actions">
          <Button ref={cancel} variant="outline" disabled={busy} onClick={cancelDelete}>Cancel</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
            <Trash2 /> {busy ? 'Stopping services…' : 'Delete workspace'}
          </Button>
          {busy && <span className="sr-only" role="status">Stopping workspace services before deletion.</span>}
        </div>
      ) : (
        <>
          <form className="form-grid workspace-name-form" onSubmit={rename}>
            <label>Workspace name<input required maxLength={255} value={name} disabled={busy} onChange={(event) => {
              setName(event.target.value)
              setSaved(false)
            }} /></label>
            <div className="workspace-name-actions">
              {saved && <span role="status">Name saved.</span>}
              <Button type="submit" disabled={busy || !name.trim() || name.trim() === workspace.name}>{workspaceBusy ? 'Saving…' : 'Save name'}</Button>
            </div>
          </form>
          {typeof desktop?.getMigrations === 'function' && <MigrationSettings desktop={desktop} workspace={workspace} busy={busy} onSaving={setSavingMigration} />}
          <div className="workspace-settings-actions">
            <Button variant="outline" disabled={busy} onClick={onEnvironment}><FileCog /> Edit .env</Button>
            <Button ref={deleteButton} variant="outline" className="workspace-delete-trigger" disabled={busy} onClick={() => {
              setConfirming(true)
              setError('')
            }}><Trash2 /> Delete workspace</Button>
          </div>
        </>
      )}
    </Modal>
  )
}
