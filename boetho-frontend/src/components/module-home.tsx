import { FolderOpen, FolderPlus, Play, Server, Square } from 'lucide-react'
import type { Application, ProcessStatus, Workspace } from '../model'
import { Button } from './ui/button'
import './module-home.css'

const stateLabels = {
  running: 'Running',
  starting: 'Starting',
  stopped: 'Stopped',
  failed: 'Failed',
  conflict: 'Port in use',
} satisfies Record<ProcessStatus['status'], string>

function ServiceHealth({ applications, status, onLogs }: {
  onLogs: (id: number) => void
  applications: Application[]
  status: Record<string, ProcessStatus>
}) {
  const services = applications.map(({ id, name, port }) => ({
    id, name,
    port: Number.isInteger(port) ? port : null,
    state: status[id]?.status ?? 'stopped',
  }))
  const running = services.filter(({ state }) => state === 'running').length
  const attention = services.filter(({ state }) => state === 'failed' || state === 'conflict').length
  const ports = services.filter(({ port }) => port !== null).length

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
              {services.map(({ id, name, port, state }) => (
                <tr key={id}>
                  <th scope="row"><button type="button" title={`View ${name} logs`} aria-label={`View ${name} logs`} onClick={() => onLogs(id)}>{name}</button></th>
                  <td>{port === null ? <><span aria-hidden="true">—</span><span className="sr-only">Not configured</span></> : <code>:{port}</code>}</td>
                  <td><span className="home-service-state" data-state={state}>{stateLabels[state]}</span></td>
                </tr>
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
        <ServiceHealth applications={applications} status={status} onLogs={onLogs} />
        <section className="home-tools" aria-labelledby="home-tools-heading">
          <h2 id="home-tools-heading">Quick actions</h2>
          {shortcuts}
        </section>
      </div>}
    </section>
  )
}
