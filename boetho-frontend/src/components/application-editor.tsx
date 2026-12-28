import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { ApplicationFields, Desktop, Discovery, Workspace } from '../model'
import type { NextDevReview, PortChoice, ServiceBridge } from '../workbench-model'
import { errorText } from '../model'
import { checkPorts, nearbyPorts, scanCommand, validPort } from '../port-review'
import { commandWithPort } from '../workspace-view'
import { Modal } from './dialog'
import { PortPicker } from './port-picker'
import { Button } from './ui/button'

export function ApplicationEditor({
  workspace,
  initial,
  candidates,
  reviewNextDev,
  reviewPorts,
  excludeId,
  reviewFrom,
  editing,
  onSave,
  onClose,
}: {
  workspace: Workspace
  initial: ApplicationFields
  candidates: Discovery['applications']
  reviewNextDev: ServiceBridge['reviewNextDev']
  reviewPorts: Desktop['reviewPorts']
  excludeId?: number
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
    path: string; command: string; port: number | null; result: NextDevReview | null
  }>()
  const [refresh, setRefresh] = useState(0)
  const [probes, setProbes] = useState<{ request: number[]; revision: number; choices: Map<number, PortChoice> }>()
  const portInput = useRef<HTMLInputElement>(null)
  const saving = useRef(false)
  const nextPort = port === '' ? null : Number(port)
  const folder = fields.path.trim()
  const found = !editing && candidate !== '' ? candidates[Number(candidate)] : undefined
  const scanned = found && found.path === folder && found.command === fields.command ? found : undefined
  const generated = scanned && validPort(nextPort) ? scanCommand(scanned, nextPort) : undefined
  const startupCommand = generated ?? fields.command
  const command = startupCommand.trim()
  const review = checked?.path === folder && checked.command === command && checked.port === nextPort ? checked.result : null
  const unchanged = editing && command === initial.command && folder === initial.path && nextPort === initial.port
  const declared = review?.source === 'script' ? review.port : scanned?.portKind === 'fixed' ? scanned.port : undefined
  const recognized = review?.source === 'command'
  const proposed = generated || declared ? command : commandWithPort(command, recognized ? review.port : fields.port, nextPort, recognized)
  const needsReview = !unchanged && review && (review.command !== command || review.port !== nextPort)
  const target = declared ?? nextPort ?? review?.port
  const original = scanned?.defaultPort ?? initial.port ?? (review?.source === 'suggested' ? 3000 : review?.port)
  const request = useMemo(() => !validPort(target) ? [] : declared ? [target] : nearbyPorts(target, original),
    [target, original, declared])
  const choices = probes?.request === request && probes.revision === refresh ? probes.choices : undefined
  const free = (value: number) => choices?.get(value)?.state === 'free'
  const blocked = (nextPort !== null && !free(nextPort)) || Boolean(needsReview) || proposed !== command

  useEffect(() => {
    if (!request.length) return
    let active = true
    const timer = window.setTimeout(async () => {
      const choices = await checkPorts(reviewPorts, workspace.path, request, [], excludeId)
      if (active) setProbes({ request, revision: refresh, choices })
    }, 200)
    return () => { active = false; window.clearTimeout(timer) }
  }, [workspace.path, request, refresh, reviewPorts, excludeId])

  useEffect(() => {
    if (!folder || !command || (nextPort !== null && !validPort(nextPort))) return
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const result = await reviewNextDev(workspace.path, folder, command, nextPort)
        if (active) setChecked({ path: folder, command, port: nextPort, result })
      } catch {
        // The user may still be typing the folder. Submit validates it again.
      }
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [workspace.path, folder, command, nextPort, reviewNextDev, refresh])

  function applyPort(value: number, replacement?: string) {
    if (busy || !free(value)) return
    if (replacement) setFields({ ...fields, command: replacement, port: value })
    setPort(String(value))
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
    if (saving.current || blocked) return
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
      setChecked({ path: folder, command, port: nextPort, result: next })
      if (next && !unchanged && (next.port !== nextPort || next.command !== command)) {
        setError('Review the Next.js command and expected port before saving.')
        portInput.current?.focus()
        return
      }
      if (nextPort !== null && (await checkPorts(reviewPorts, workspace.path, [nextPort], [], excludeId)).get(nextPort)?.state !== 'free') {
        setError(`Port ${nextPort} is no longer available. Review the port before saving.`)
        setRefresh(value => value + 1)
        return
      }
      await onSave({ name, path: folder, command, port: nextPort })
    } catch (failure) {
      setError(errorText(failure))
      setRefresh(value => value + 1)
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
      <form className="form-grid application-editor" onSubmit={submit} aria-busy={busy} onChange={() => setError('')}>
        {!editing && candidates.length > 0 && (
          <label>Discovered applications
            <select value={candidate} disabled={busy} onChange={(event) => selectCandidate(event.target.value)}>
              <option value="">Configure manually</option>
              {candidates.map((app, index) => <option value={index} key={JSON.stringify([app.path, app.command])}>{app.name} — {app.path.replace(workspace.path, '').replace(/^[/\\]/, '') || '.'}</option>)}
            </select>
          </label>
        )}
        <label>Application name<input value={fields.name} readOnly={busy} onChange={(event) => setFields({ ...fields, name: event.target.value })} maxLength={120} required /></label>
        <label>Application folder<input className="mono" value={fields.path} readOnly={busy} onChange={(event) => setFields({ ...fields, command: startupCommand, path: event.target.value })} maxLength={4096} required /></label>
        <label>Startup command<input className="mono" value={startupCommand} readOnly={busy} placeholder="npm run dev" onChange={(event) => setFields({ ...fields, command: event.target.value, port: nextPort })} maxLength={4096} required /></label>
        <label>Expected port
          <input ref={portInput} className="mono" type="number" inputMode="numeric" min={1} max={65535} step={1}
            readOnly={busy || Boolean(declared)} required={Boolean(scanned?.port)}
            aria-describedby="port-help next-port-review" value={port} onChange={(event) => setPort(event.target.value)} placeholder={review ? String(review.port) : undefined} />
          <span className="field-optional" id="port-help">{declared
            ? `Port ${declared} is fixed in the project. Review the script before changing it.`
            : generated ? 'The startup command follows the selected port.'
              : editing && initial.port != null ? `Saved port: ${initial.port}. Match the port in your command.`
              : 'Match the port in your command. Leave blank for workers.'}</span>
        </label>
        {request.length > 0 && <PortPicker name={fields.name || 'this application'} current={nextPort}
          choices={choices ? [...choices.values()] : []} disabled={busy} checking={!choices}
          onRefresh={() => setRefresh(value => value + 1)}
          onSelect={declared ? undefined : value => applyPort(value)} />}
        <div className="next-port-review">
          <div id="next-port-review" role="status" aria-atomic="true">
            {proposed !== command ? <>Review the updated startup command:<code className="mono">{proposed}</code></> : review && <>
              {review.source === 'script' ? 'Port declared in package.json' : review.source === 'suggested' ? 'Suggested Next.js port' : 'Next.js command port'}: {review.port}.
              {review.command !== command && <code className="mono">{review.command}</code>}
            </>}
          </div>
          {proposed !== command && nextPort !== null ? (
            <Button type="button" size="sm" variant="outline" disabled={busy || !free(nextPort)}
              onClick={() => applyPort(nextPort, proposed)}>Apply command</Button>
          ) : review && (review.command !== command || review.port !== nextPort) && (
            <Button type="button" size="sm" variant="outline" disabled={busy || !free(review.port)}
              onClick={() => applyPort(review.port, review.command)}>Use port {review.port}</Button>
          )}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || blocked}>{busy ? 'Saving…' : 'Save application'}</Button>
        </div>
      </form>
    </Modal>
  )
}
