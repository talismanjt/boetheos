import { useState } from 'react'
import type { FormEvent } from 'react'
import { CircleAlert, Folder, LoaderCircle, Server } from 'lucide-react'
import type { Application, ApplicationFields, Discovery, ProcessStatus, Workspace } from '../model'
import { errorText } from '../model'
import { sameDiscovery, working } from '../workspace-view'
import { Modal } from './dialog'
import { Button } from './ui/button'
import './workspace-scan-dialog.css'

const importLimit = 2000

export type WorkspaceScan =
  | { path: string; status: 'scanning' }
  | { path: string; status: 'failed'; error: string }
  | { path: string; status: 'ready'; result: Discovery }

type ReviewProps = {
  status: Record<string, ProcessStatus>
  onReview: (application: Application) => void
}

function ServicePreview({ result, existing, onSave, onClose, busy, setBusy, status, onReview }: ReviewProps & {
  result: Discovery
  existing?: Workspace
  onSave: (result: Discovery, selected: ApplicationFields[]) => Promise<void>
  onClose: () => void
  busy: boolean
  setBusy: (busy: boolean) => void
}) {
  const services = result.applications.map((service) => ({
    ...service,
    alreadyAdded: Boolean(service.savedNext) || existing?.applications.some((application) => sameDiscovery(application, service)),
  }))
  const available = services.flatMap((service, index) => service.alreadyAdded || service.conflict ? [] : [index])
  const bulkSelection = available.slice(0, importLimit)
  const [selected, setSelected] = useState(() => new Set(bulkSelection))
  const [error, setError] = useState('')
  const selection = available.filter((index) => selected.has(index))
  const maxSelected = selection.length === bulkSelection.length
  const conflicts = services.some((service) => !service.alreadyAdded && service.conflict)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onSave(result, selection.map((index) => {
        const { name, path, command, port } = services[index]
        return { name, path, command, port }
      }))
    } catch (failure) {
      setError(errorText(failure))
      setBusy(false)
    }
  }

  return (
    <form className="workspace-scan-form" onSubmit={submit}>
      {result.warning && <p className="workspace-scan-warning"><CircleAlert aria-hidden="true" />{result.warning}</p>}
      {services.length ? (
        <>
          <div className="workspace-scan-summary">
            <strong role="status">{services.length} {services.length === 1 ? 'service' : 'services'} found</strong>
            {available.length > 0 && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(new Set(maxSelected ? [] : bulkSelection))}>
                {maxSelected ? 'Deselect all' : available.length > importLimit ? 'Select first 2,000' : 'Select all available'}
              </Button>
            )}
          </div>
          <ul className="workspace-scan-services" aria-label="Detected services">
            {services.map((service, index) => {
              const saved = service.savedNext
              const portless = saved?.port === null ? existing?.applications.find(app => app.id === saved.id) : undefined
              const preview = saved?.port != null ? saved : service
              const note = saved ? `Already added as “${saved.name}” in ${saved.workspace}${saved.port ? '' : ' without a port'}.`
                : service.alreadyAdded ? 'Already added' : service.conflict
              const relative = service.path.slice(result.path.length).replace(/^[/\\]/, '')
              return (
                <li className={note ? 'workspace-scan-service blocked' : 'workspace-scan-service'} key={JSON.stringify([service.path, service.name, service.command])}>
                  <input
                    id={'scan-service-' + index}
                    type="checkbox"
                    aria-label={'Add ' + service.name}
                    aria-describedby={`scan-command-${index} scan-port-${index}${note ? ` scan-note-${index}` : ''}`}
                    checked={!note && selected.has(index)}
                    disabled={Boolean(note) || busy || (selection.length >= importLimit && !selected.has(index))}
                    onChange={(event) => {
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
                    <code id={'scan-command-' + index} className="mono" title={preview.command}>{preview.command}</code>
                    {note && <span id={'scan-note-' + index} className={service.alreadyAdded ? 'workspace-scan-added' : 'workspace-scan-warning'}>{note}</span>}
                  </label>
                  <span id={'scan-port-' + index} className="workspace-scan-port mono">
                    {service.nextPortSource && <span>{saved?.port ? 'Saved' : service.nextPortSource === 'script' ? 'Declared' : 'Suggested'} </span>}
                    {preview.port === null ? 'No port set' : ':' + preview.port}
                  </span>
                  {portless && !working(status[portless.id]) && (
                    <Button type="button" size="sm" className="scan-review" variant="outline" disabled={busy}
                      aria-label={`Review saved service ${portless.name}`}
                      onClick={() => onReview(portless)}>Review saved service</Button>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="workspace-scan-hint">{conflicts
            ? 'Open the workspace, then choose Services → Add service to review a busy port.'
            : 'Imported services stay stopped until you start them.'}</p>
          {available.length > importLimit && <p className="workspace-scan-hint">Add up to 2,000 services at a time. Scan again to add more.</p>}
        </>
      ) : (
        <div className="workspace-scan-empty" role="status">
          <Server aria-hidden="true" />
          <div><strong>No supported services found</strong><p>Open the workspace to add a service manually.</p></div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions workspace-scan-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy
          ? 'Saving…'
          : selection.length === 0
            ? existing ? 'Open workspace' : 'Add workspace'
            : `Add ${selection.length} ${selection.length === 1 ? 'service' : 'services'}`}
        </Button>
      </div>
    </form>
  )
}

export function WorkspaceScanDialog({ scan, existing, onRetry, onSave, onClose, status, onReview }: ReviewProps & {
  scan: WorkspaceScan
  existing?: Workspace
  onRetry: () => void
  onSave: (result: Discovery, selected: ApplicationFields[]) => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal title="Scan workspace folder" description="Review the development services detected in this folder."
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
        {scan.status === 'ready' && <ServicePreview result={scan.result} existing={existing} busy={busy} status={status} onReview={onReview}
          setBusy={setBusy} onSave={onSave} onClose={onClose} />}
      </div>
    </Modal>
  )
}
