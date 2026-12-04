import { useState } from 'react'
import type { FormEvent } from 'react'
import type { ApplicationFields, Workspace } from '../model'
import { errorText } from '../model'
import { commandWithPort } from '../workspace-view'
import { Modal } from './dialog'
import { Button } from './ui/button'

export function ApplicationEditor({
  workspace,
  initial,
  candidates,
  editing,
  onSave,
  onClose,
}: {
  workspace: Workspace
  initial: ApplicationFields
  candidates: ApplicationFields[]
  editing: boolean
  onSave: (fields: ApplicationFields) => Promise<void>
  onClose: () => void
}) {
  const [fields, setFields] = useState(initial)
  const [port, setPort] = useState(initial.port?.toString() ?? '')
  const [candidate, setCandidate] = useState(() => {
    const index = candidates.findIndex((app) => app.path === initial.path && app.command === initial.command)
    return index < 0 ? '' : String(index)
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nextPort = port === '' ? null : Number(port)
  const startupCommand = commandWithPort(fields.command, fields.port, nextPort)

  function selectCandidate(value: string) {
    setCandidate(value)
    const application = value === '' ? { name: '', path: workspace.path, command: '', port: null } : candidates[Number(value)]
    setFields(application)
    setPort(application.port?.toString() ?? '')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = fields.name.trim()
    const path = fields.path.trim()
    const command = startupCommand.trim()

    if (!name || !path || !command) {
      setError('Enter an application name, folder, and startup command.')
      return
    }

    setBusy(true)
    setError('')
    try {
      await onSave({ name, path, command, port: nextPort })
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit application' : 'Add application'}
      description="Review the folder and command before Boetheos starts this application."
      onClose={() => { if (!busy) onClose() }}
    >
      <form className="form-grid" onSubmit={submit}>
        {!editing && candidates.length > 0 && (
          <label>Discovered applications
            <select value={candidate} onChange={(event) => selectCandidate(event.target.value)}>
              <option value="">Configure manually</option>
              {candidates.map((app, index) => <option value={index} key={JSON.stringify([app.path, app.command])}>{app.name} — {app.path.replace(workspace.path, '').replace(/^[/\\]/, '') || '.'}</option>)}
            </select>
          </label>
        )}
        <label>Application name<input value={fields.name} onChange={(event) => setFields({ ...fields, name: event.target.value })} maxLength={120} required /></label>
        <label>Application folder<input className="mono" value={fields.path} onChange={(event) => setFields({ ...fields, path: event.target.value })} maxLength={4096} required /></label>
        <label>Startup command<input className="mono" value={startupCommand} placeholder="npm run dev" onChange={(event) => setFields({ ...fields, command: event.target.value, port: nextPort })} maxLength={4096} required /></label>
        <label>Expected port <span className="field-optional">(optional)</span><input className="mono" type="number" inputMode="numeric" min={1} max={65535} step={1} value={port} onChange={(event) => setPort(event.target.value)} placeholder="5173" /><span className="field-optional">Use the port your command listens on. Leave blank for workers and other processes without a port.</span></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save application'}</Button>
        </div>
      </form>
    </Modal>
  )
}
