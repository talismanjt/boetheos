import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { ApplicationFields, Workspace } from '../model'
import type { NextDevReview, ServiceBridge } from '../workbench-model'
import { errorText } from '../model'
import { commandWithPort } from '../workspace-view'
import { Modal } from './dialog'
import { Button } from './ui/button'

export function ApplicationEditor({
  workspace,
  initial,
  candidates,
  reviewNextDev,
  reviewFrom,
  editing,
  onSave,
  onClose,
}: {
  workspace: Workspace
  initial: ApplicationFields
  candidates: ApplicationFields[]
  reviewNextDev: ServiceBridge['reviewNextDev']
  reviewFrom?: HTMLElement | null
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
  const [checked, setChecked] = useState<{
    path: string; raw: string; command: string; port: number | null; result: NextDevReview | null
  }>()
  const portInput = useRef<HTMLInputElement>(null)
  const saving = useRef(false)
  const nextPort = port === '' ? null : Number(port)
  const folder = fields.path.trim()
  const raw = fields.command
  const recognized = checked?.path === folder && checked.raw === raw && checked.result?.source === 'command'
  const startupCommand = commandWithPort(raw, fields.port, nextPort, recognized)
  const command = startupCommand.trim()
  const review = checked?.path === folder && checked.command === command && checked.port === nextPort ? checked.result : null
  const unchanged = editing && command === initial.command && folder === initial.path && nextPort === initial.port

  useEffect(() => {
    if (!folder || !command) return
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const result = await reviewNextDev(workspace.path, folder, command, nextPort)
        if (active) setChecked({ path: folder, raw, command, port: nextPort, result })
      } catch {
        // The user may still be typing the folder. Submit validates it again.
      }
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [workspace.path, folder, raw, command, nextPort, reviewNextDev])

  function applyPort(next: NextDevReview) {
    setFields({ ...fields, command: next.command, port: next.port })
    setPort(String(next.port))
    setError('')
    portInput.current?.focus()
  }

  function selectCandidate(value: string) {
    setCandidate(value)
    const application = value === '' ? { name: '', path: workspace.path, command: '', port: null } : candidates[Number(value)]
    setFields(application)
    setPort(application.port?.toString() ?? '')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const name = fields.name.trim()
    if (!name || !folder || !command) {
      setError('Enter an application name, folder, and startup command.')
      return
    }

    saving.current = true
    setBusy(true)
    setError('')
    try {
      const next = await reviewNextDev(workspace.path, folder, command, nextPort)
      setChecked({ path: folder, raw, command, port: nextPort, result: next })
      if (next && !unchanged && (next.port !== nextPort || next.command !== command)) {
        setError('Review the Next.js command and expected port before saving.')
        portInput.current?.focus()
        return
      }
      if (next?.busy && !unchanged && !review?.busy) {
        setError(`Port ${next.port} is in use. Check the listener before saving.`)
        return
      }
      await onSave({ name, path: folder, command, port: nextPort })
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit application' : 'Add application'}
      description="Review the folder and command before Boetheos starts this application."
      returnFocus={reviewFrom}
      focusOnOpen={reviewFrom ? () => portInput.current : undefined}
      onClose={() => { if (!busy) onClose() }}
    >
      <form className="form-grid" onSubmit={submit} aria-busy={busy} onChange={() => setError('')}>
        {!editing && candidates.length > 0 && (
          <label>Discovered applications
            <select value={candidate} disabled={busy} onChange={(event) => selectCandidate(event.target.value)}>
              <option value="">Configure manually</option>
              {candidates.map((app, index) => <option value={index} key={JSON.stringify([app.path, app.command])}>{app.name} — {app.path.replace(workspace.path, '').replace(/^[/\\]/, '') || '.'}</option>)}
            </select>
          </label>
        )}
        <label>Application name<input value={fields.name} readOnly={busy} onChange={(event) => setFields({ ...fields, name: event.target.value })} maxLength={120} required /></label>
        <label>Application folder<input className="mono" value={fields.path} readOnly={busy} onChange={(event) => setFields({ ...fields, path: event.target.value })} maxLength={4096} required /></label>
        <label>Startup command<input className="mono" value={startupCommand} readOnly={busy} placeholder="npm run dev" onChange={(event) => setFields({ ...fields, command: event.target.value, port: nextPort })} maxLength={4096} required /></label>
        <label>Expected port
          <input ref={portInput} className="mono" type="number" inputMode="numeric" min={1} max={65535} step={1} readOnly={busy}
            aria-describedby="port-help next-port-review" value={port} onChange={(event) => setPort(event.target.value)} placeholder={review ? String(review.port) : undefined} />
          <span className="field-optional" id="port-help">Match the port in your command. Leave blank for workers.</span>
        </label>
        <div className="next-port-review">
          <div id="next-port-review" role="status" aria-atomic="true">
            {review && <>
              {review.source === 'script' ? 'Port declared in package.json' : review.source === 'suggested' ? 'Suggested Next.js port' : 'Next.js command port'}: {review.port}.
              {review.busy && <span className="workspace-scan-warning">Port {review.port} is in use. Check the listener before starting this service.</span>}
              {review.command !== command && <code className="mono">{review.command}</code>}
            </>}
          </div>
          {review && (review.command !== command || review.port !== nextPort) && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => applyPort(review)}>Use port {review.port}</Button>
          )}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save application'}</Button>
        </div>
      </form>
    </Modal>
  )
}
