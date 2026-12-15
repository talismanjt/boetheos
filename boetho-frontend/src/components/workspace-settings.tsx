import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { FileCog, Folder, Trash2 } from 'lucide-react'
import type { Workspace } from '../model'
import { errorText } from '../model'
import { Modal } from './dialog'
import { Button } from './ui/button'

export function WorkspaceSettings({ workspace, onClose, onEnvironment, onRename, onDelete }: {
  workspace: Workspace
  onClose: () => void
  onEnvironment: () => void
  onRename: (workspace: Workspace, name: string) => Promise<void>
  onDelete: (workspace: Workspace) => Promise<boolean>
}) {
  const [name, setName] = useState(workspace.name)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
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
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await onRename(workspace, name.trim())
      setName(name.trim())
      setSaved(true)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (await onDelete(workspace)) return
    } catch (failure) {
      setError(errorText(failure))
    }
    setBusy(false)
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
              <Button type="submit" disabled={busy || !name.trim() || name.trim() === workspace.name}>{busy ? 'Saving…' : 'Save name'}</Button>
            </div>
          </form>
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
