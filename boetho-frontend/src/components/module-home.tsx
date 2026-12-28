import { Fragment } from 'react'
import { FolderOpen, FolderPlus, Play, Server, Square } from 'lucide-react'
import type { Application, ProcessStatus, Workspace } from '../model'
import { serviceDetail, serviceLabel, servicePort } from '../workspace-view'
import { Button } from './ui/button'
import './module-home.css'

function ServiceHealth({ applications, status, onLogs, onRetry, busy }: {
  onLogs: (id: number) => void
  onRetry: (app: Application) => void
  busy: boolean
  applications: Application[]
  status: Record<string, ProcessStatus>
}) {
  const services = applications.map((app) => ({
    app,
    port: servicePort(app.port, status[app.id]),
    state: status[app.id]?.status ?? 'stopped',
    detail: serviceDetail(status[app.id], app.port),
    ownerId: status[app.id]?.ownerId,
    reason: status[app.id]?.reason,
  }))
  const running = services.filter(({ state }) => state === 'running').length
  const attention = services.filter(({ state, reason }) => state === 'failed' || state === 'conflict' || reason === 'slow').length
  const ports = applications.filter(({ port }) => Number.isInteger(port)).length

  return (
    <section className="home-health" aria-labelledby="home-health-heading">
      <h2 id="home-health-heading">Service health</h2>
      {services.length ? (
        <>
          <dl className="home-counts" aria-label="Service totals">
            <div><dt>Services</dt><dd>{services.length}</dd></div>
            <div><dt>Running</dt><dd data-state={running ? 'running' : undefined}>{running}</dd></div>
            <div><dt>Need attention</dt><dd data-state={attention ? 'failed' : undefined}>{attention}</dd></div>
            <div><dt>Ports configured</dt><dd>{ports}</dd></div>
          </dl>
          <table aria-labelledby="home-health-heading">
            <thead>
              <tr><th scope="col">Service</th><th scope="col">Port</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {services.map(({ app, port, state, detail, ownerId, reason }) => (
                <Fragment key={app.id}>
                  <tr>
                    <th scope="row"><button type="button" id={`home-logs-${app.id}`} title={`View ${app.name} logs`} aria-label={`View ${app.name} logs`} onClick={() => onLogs(app.id)}>{app.name}</button></th>
                    <td>{port === null ? <><span aria-hidden="true">—</span><span className="sr-only">Not configured</span></> : <code>:{port}</code>}</td>
                    <td><span className="home-service-state" data-state={state} aria-describedby={detail ? `home-detail-${app.id}` : undefined}>{serviceLabel(status[app.id])}</span></td>
                  </tr>
                  {detail && <tr className="service-detail"><td colSpan={3}>
                    <div>
                      <span id={`home-detail-${app.id}`}>{detail}</span>
                      {ownerId && <Button variant="outline" size="sm" aria-label={`View logs for the active service blocking ${app.name}`} onClick={() => onLogs(ownerId)}>View logs</Button>}
                      {reason === 'missing-tool' && <Button variant="outline" size="sm" disabled={busy} aria-label={`Retry ${app.name}`} onClick={() => {
                        document.getElementById(`home-logs-${app.id}`)?.focus()
                        onRetry(app)
                      }}>Retry</Button>}
                    </div>
                  </td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p>No services configured. Use Manage services to scan this workspace or add a service.</p>
      )}
    </section>
  )
}

export function ModuleHome({
  workspace,
  loaded,
  status,
  setupActive,
  setupBusy,
  onLogs,
  onRetry,
  onAddWorkspace,
  onToggleSetup,
  onManageServices,
  shortcuts,
}: {
  workspace?: Workspace
  loaded: boolean
  status: Record<string, ProcessStatus>
  setupActive: boolean
  setupBusy: boolean
  onLogs: (id: number) => void
  onRetry: (app: Application) => void
  onAddWorkspace: () => void
  onToggleSetup: () => void
  onManageServices: () => void
  shortcuts?: React.ReactNode
}) {
  const applications = workspace?.applications ?? []
  return (
    <section className="module-home" aria-labelledby="module-home-heading">
      <div className="module-home-heading">
        <h1 id="module-home-heading" tabIndex={-1}>Home</h1>
        <p>{loaded && !workspace ? 'Add a workspace to start managing your local services.' : 'Local services and tools for your workspace.'}</p>
      </div>
      <section className="home-workspace" aria-labelledby="home-workspace-heading">
        <div className="home-workspace-main">
          <div className="home-workspace-icon" aria-hidden="true">{workspace ? <FolderOpen /> : <FolderPlus />}</div>
          <div className="home-workspace-copy">
            <h2 id="home-workspace-heading">{workspace?.name ?? (loaded ? 'Add your first workspace' : 'Loading workspace…')}</h2>
            {workspace ? <p className="home-path" title={workspace.path}>{workspace.path}</p>
              : loaded && <p>Choose a project folder to discover its services.</p>}
          </div>
          <div className="home-workspace-actions">
            {workspace ? (
              <>
                <Button size="sm" variant="outline" onClick={onManageServices}><Server /> Manage services</Button>
                <Button size="sm" variant={setupActive ? 'outline' : 'default'} disabled={!applications.length || setupBusy} onClick={onToggleSetup}>
                  {setupActive ? <Square /> : <Play />}
                  {setupBusy ? (setupActive ? 'Stopping setup…' : 'Starting setup…') : setupActive ? 'Stop setup' : 'Start setup'}
                </Button>
              </>
            ) : (
              <Button size="sm" disabled={!loaded} onClick={onAddWorkspace}><FolderPlus /> Add workspace</Button>
            )}
          </div>
        </div>
      </section>
      {workspace && <div className="home-dashboard">
        <ServiceHealth applications={applications} status={status} onLogs={onLogs} onRetry={onRetry} busy={setupBusy} />
        <section className="home-tools" aria-labelledby="home-tools-heading">
          <h2 id="home-tools-heading">Quick actions</h2>
          {shortcuts}
        </section>
      </div>}
    </section>
  )
}
