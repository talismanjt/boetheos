import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CircleAlert, Folder, LoaderCircle, Server } from 'lucide-react'
import type { Application, ApplicationFields, Desktop, Discovery, ProcessStatus, Workspace } from '../model'
import type { PortChoice } from '../workbench-model'
import { errorText } from '../model'
import { checkPorts, importLimit, nearbyPorts, portStatus, scanCommand, selectAvailable, validPort } from '../port-review'
import { sameDiscovery, working } from '../workspace-view'
import { Modal } from './dialog'
import { PortPicker } from './port-picker'
import { Button } from './ui/button'
import './workspace-scan-dialog.css'

export type WorkspaceScan =
  | { path: string; status: 'scanning' }
  | { path: string; status: 'failed'; error: string }
  | { path: string; status: 'ready'; result: Discovery }

type ReviewProps = {
  status: Record<string, ProcessStatus>
  onReview: (application: Application) => void
  reviewPorts: Desktop['reviewPorts']
}

type PortRequest = { ports: number[]; selected: number[]; initial?: boolean }

function ServicePreview({ result, existing, onSave, onClose, busy, setBusy, status, onReview, reviewPorts }: ReviewProps & {
  result: Discovery
  existing?: Workspace
  onSave: (result: Discovery, selected: ApplicationFields[]) => Promise<void>
  onClose: () => void
  busy: boolean
  setBusy: (busy: boolean) => void
}) {
  const detected = useMemo(() => result.applications.map(service => {
    const saved = service.savedNext ?? existing?.applications.find(app => sameDiscovery(app, service))
    return { ...service, saved: Boolean(saved), preview: saved }
  }), [result, existing])
  const [overrides, setOverrides] = useState<Record<number, number>>({})
  const services = detected.map((service, index) => {
    const port = overrides[index]
    const command = scanCommand(service, port)
    return command ? { ...service, command, port } : service
  })
  const [selected, setSelected] = useState(new Set<number>())
  const [checks, setChecks] = useState(new Map<number, PortChoice>())
  const [picker, setPicker] = useState<{ index: number; ports: number[] }>()
  const [request, setRequest] = useState<PortRequest | null>(() => ({
    ports: detected.flatMap(row => row.saved ? [] : [row.port, row.defaultPort].filter(validPort)),
    selected: [], initial: true,
  }))
  const [error, setError] = useState('')
  const locked = busy || Boolean(request)
  const selection = services.flatMap((row, index) => selected.has(index) && !row.saved ? [index] : [])
  const owners = new Map<number, number>()
  for (const index of selection) {
    const port = services[index].port
    if (port !== null) owners.set(port, index)
  }
  const bulk = selectAvailable(services, checks, selected)
  const allSelected = bulk.size === selected.size
  const invalid = selection.some(index => {
    const { port, conflict } = services[index]
    return port === null ? Boolean(conflict) : owners.get(port) !== index || checks.get(port)?.state !== 'free'
  })

  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      const fresh = await checkPorts(reviewPorts, result.path, request.ports, request.selected, undefined, controller.signal)
      if (controller.signal.aborted) return
      // Selection is transient. Derive it per row instead of overwriting the
      // underlying probe when another row looks at an already selected port.
      setChecks(previous => {
        const next = new Map(previous)
        for (const [port, choice] of fresh) if (choice.state !== 'selected') next.set(port, choice)
        return next
      })
      if (request.initial) setSelected(selectAvailable(detected, fresh))
      setRequest(null)
    }, 0)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [request, reviewPorts, result.path, detected])

  function choiceFor(port: number, index: number): PortChoice {
    const owner = owners.get(port)
    if (owner !== undefined && owner !== index) return { port, state: 'selected', owner: services[owner].name }
    return checks.get(port) ?? { port, state: 'unknown' }
  }

  const hints = new Map(result.environment?.map(item => [item.folder, item.hint]))
  const suggested = selection.find(i => services[i].port && services[i].name.endsWith('· Frontend'))
    ?? selection.find(i => services[i].port && services[i].portKind !== 'reverb')

  function showPorts(index: number, ports: number[]) {
    setPicker({ index, ports })
    setRequest({ ports, selected: [...owners].filter(([, owner]) => owner !== index).map(([port]) => port) })
  }

  function choosePort(index: number, port: number) {
    if (locked || (!selected.has(index) && selected.size >= importLimit) || choiceFor(port, index).state !== 'free'
      || !scanCommand(detected[index], port)) return
    setOverrides({ ...overrides, [index]: port })
    setSelected(new Set(selected).add(index))
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked || invalid || selection.length > importLimit) return
    setBusy(true)
    setError('')
    try {
      await onSave(result, selection.map((index) => {
        const { name, path, command, port } = services[index]
        return { name, path, command, port }
      }))
    } catch (failure) {
      setError(errorText(failure))
      setRequest({ ports: [...owners.keys()], selected: [] })
      setBusy(false)
    }
  }

  return (
    <form className="workspace-scan-form" onSubmit={submit}>
      {result.warning && <p className="workspace-scan-warning"><CircleAlert aria-hidden="true" />{result.warning}</p>}
      {hints.has(result.path) && <p className="workspace-scan-hint">Workspace root · {hints.get(result.path)}</p>}
      {services.length ? (
        <>
          <div className="workspace-scan-summary">
            <strong role="status">{request?.initial ? 'Checking ports…' : `${selection.length} of ${services.length} selected`}</strong>
            {bulk.size > 0 && (
              <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={() => {
                setSelected(allSelected ? new Set() : bulk)
                setError('')
              }}>
                {allSelected ? 'Deselect all' : bulk.size === importLimit ? 'Select up to 2,000' : 'Select all available'}
              </Button>
            )}
          </div>
          <ul className="workspace-scan-services" aria-label="Detected services">
            {services.map((service, index) => {
              const saved = service.savedNext
              const portless = saved?.port === null ? existing?.applications.find(app => app.id === saved.id) : undefined
              const preview = service.preview ?? service
              const editable = !service.saved && service.port !== null && Boolean(scanCommand(service, service.port))
              const choice = !service.saved && service.port !== null ? choiceFor(service.port, index) : undefined
              const original = service.defaultPort ?? detected[index].port
              const other = choice && validPort(original) && original !== service.port ? choiceFor(original, index) : undefined
              const unavailable = choice && choice.state !== 'free' && !request?.initial
              const atLimit = selected.size >= importLimit && !selected.has(index)
              const expanded = picker?.index === index
              const note = saved ? `Already added as “${saved.name}” in ${saved.workspace}${saved.port ? '' : ' without a port'}.`
                : service.saved ? 'Already added' : !choice ? service.conflict
                : unavailable ? `${portStatus(choice)}. ${editable ? 'Choose another port or skip this service.' : 'Review the fixed port in the project or skip this service.'}` : ''
              const relative = service.path.slice(result.path.length).replace(/^[/\\]/, '')
              const source = service.saved ? 'Saved' : overrides[index] ? 'Chosen' : editable ? 'Suggested' : 'Declared'
              return (
                <li className={note ? 'workspace-scan-service blocked' : 'workspace-scan-service'} key={index}>
                  <input
                    id={'scan-service-' + index}
                    type="checkbox"
                    aria-label={'Add ' + service.name}
                    aria-describedby={`scan-command-${index} scan-port-${index}${note ? ` scan-note-${index}` : ''}`}
                    checked={selected.has(index)}
                    disabled={locked || atLimit || (Boolean(note) && !selected.has(index))}
                    onChange={(event) => {
                      setError('')
                      const checked = event.target.checked
                      setSelected((current) => {
                        const next = new Set(current)
                        if (checked) next.add(index)
                        else next.delete(index)
                        return next
                      })
                    }}
                  />
                  <label className="workspace-scan-service-details" htmlFor={'scan-service-' + index}>
                    <strong>{service.name}</strong>
                    <small className="mono" title={service.path}>{relative || 'Workspace root'}</small>
                    {relative && services[index - 1]?.path !== service.path && <small>{hints.get(service.path)}</small>}
                    {suggested === index && <small>Suggested live page · Change during environment review</small>}
                    <code id={'scan-command-' + index} className="mono" title={preview.command}>{preview.command}</code>
                    {other && !request?.initial && <span className="workspace-scan-added">Default {other.port} · {portStatus(other)}</span>}
                    {note && <span id={'scan-note-' + index} className={service.saved ? 'workspace-scan-added' : 'workspace-scan-warning'}>{note}</span>}
                  </label>
                  <div className="workspace-scan-port">
                    <span id={'scan-port-' + index}>{preview.port === null ? 'No port set' : <>
                      {source} <span className="mono">:{preview.port}</span>
                    </>}</span>
                    {choice && <Button type="button" size="sm" variant="outline" disabled={locked && !expanded}
                      aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Review'} ports for ${service.name}`}
                      onClick={() => {
                        if (expanded) setPicker(undefined)
                        else showPorts(index, editable ? nearbyPorts(choice.port, original ?? undefined) : [choice.port])
                      }}>{expanded ? 'Hide ports' : 'Review ports'}</Button>}
                  </div>
                  {expanded && choice && <PortPicker name={service.name} current={selected.has(index) ? service.port : null}
                    choices={picker.ports.map(port => choiceFor(port, index))} checking={Boolean(request)} disabled={busy}
                    onRefresh={() => showPorts(index, picker.ports)}
                    onCheck={editable ? port => showPorts(index, nearbyPorts(choice.port, original ?? undefined, port)) : undefined}
                    onSelect={editable && !atLimit ? port => choosePort(index, port) : undefined} />}
                  {portless && !working(status[portless.id]) && (
                    <Button type="button" size="sm" className="scan-review" variant="outline" disabled={busy}
                      aria-label={`Review saved service ${portless.name}`}
                      onClick={() => onReview(portless)}>Review saved service</Button>
                  )}
                </li>
              )
            })}
          </ul>
          {invalid && <p role="alert" className="workspace-scan-warning">A selected port is unavailable. Change the port or deselect that service.</p>}
          {services.length > importLimit && <p className="workspace-scan-hint">Add up to 2,000 services at a time. Scan again to add more.</p>}
        </>
      ) : (
        <div className="workspace-scan-empty" role="status">
          <Server aria-hidden="true" />
          <div><strong>No supported services found</strong><p>Continue without services and add them manually later.</p></div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions workspace-scan-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={locked || invalid}>{busy
          ? 'Saving…' : existing ? 'Continue setup' : 'Add workspace & continue'}
        </Button>
      </div>
    </form>
  )
}

export function WorkspaceScanDialog({ scan, existing, onRetry, onSave, onClose, status, onReview, reviewPorts }: ReviewProps & {
  scan: WorkspaceScan
  existing?: Workspace
  onRetry: () => void
  onSave: (result: Discovery, selected: ApplicationFields[]) => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal title="Services & ports" description="Save your selection, then review the environment. No services will start."
      onClose={() => { if (!busy) onClose() }}>
      <div className="workspace-scan">
        <div className="workspace-scan-folder">
          <Folder aria-hidden="true" />
          <div>
            {scan.status === 'ready' && <strong>{scan.result.name}</strong>}
            <code className="mono">{scan.path}</code>
          </div>
        </div>
        {scan.status === 'scanning' && (
          <div className="workspace-scan-loading" role="status">
            <LoaderCircle aria-hidden="true" /><span>Scanning folder for services…</span>
          </div>
        )}
        {scan.status === 'failed' && (
          <>
            <p className="form-error" role="alert">{scan.error}</p>
            <div className="modal-actions workspace-scan-actions">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={onRetry}>Retry scan</Button>
            </div>
          </>
        )}
        {scan.status === 'ready' && <ServicePreview key={scan.path} result={scan.result} existing={existing} busy={busy} status={status} onReview={onReview} reviewPorts={reviewPorts}
          setBusy={setBusy} onSave={onSave} onClose={onClose} />}
      </div>
    </Modal>
  )
}
