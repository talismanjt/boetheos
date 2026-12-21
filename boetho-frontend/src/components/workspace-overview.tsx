import { CircleAlert, CirclePlay, Network, Server } from 'lucide-react'
import type { Application, ProcessStatus, Workspace } from '../model'
import { Button } from './ui/button'
import './workspace-overview.css'

const stateLabels = {
  running: 'Running',
  starting: 'Starting',
  stopped: 'Stopped',
  failed: 'Failed',
  conflict: 'Port in use',
} as const

const serviceTypes = ['Laravel HTTP', 'Queue worker', 'Reverb', 'JavaScript script', 'Other command'] as const

function serviceType({ command }: Application): typeof serviceTypes[number] {
  const normalized = command.trimStart()
  if (/^php\s+artisan\s+serve\b/.test(normalized)) return 'Laravel HTTP'
  if (/^php\s+artisan\s+queue:(work|listen)\b/.test(normalized)) return 'Queue worker'
  if (/^php\s+artisan\s+reverb:start\b/.test(normalized)) return 'Reverb'
  if (/^(npm|pnpm|yarn|bun)\s+(run|start)\b/.test(normalized)) return 'JavaScript script'
  return 'Other command'
}

function ServiceChart({ title, id, total, rows }: {
  title: string
  id: string
  total: number
  rows: { label: string; count: number; color?: string }[]
}) {
  return <section className="panel overview-chart" aria-labelledby={id}>
    <div className="panel-heading"><h3 id={id}>{title}</h3></div>
    <ul className="overview-bars" role="list">
      {rows.map(({ label, count, color }) => (
        <li key={label}>
          <span>{label}</span>
          <span className="overview-bar-track" aria-hidden="true">
            <span data-color={color} style={{ width: `${100 * count / total}%` }} />
          </span>
          <strong>{count}</strong>
        </li>
      ))}
    </ul>
  </section>
}

export function WorkspaceOverview({ applications, workspace, status, loaded, onShowServices }: {
  applications: Application[]
  workspace?: Workspace
  status: Record<string, ProcessStatus>
  loaded: boolean
  onShowServices: () => void
}) {
  const totals = { running: 0, starting: 0, stopped: 0, failed: 0, conflict: 0 }
  const types = new Map<typeof serviceTypes[number], number>()
  const portApplications = applications.filter((app) => typeof app.port === 'number' && Number.isInteger(app.port))

  for (const app of applications) {
    totals[status[app.id]?.status ?? 'stopped']++
    const type = serviceType(app)
    types.set(type, (types.get(type) ?? 0) + 1)
  }

  const attentionCount = totals.failed + totals.conflict
  const metrics = [
    { label: 'Services', count: applications.length, Icon: Server, tone: 'neutral' },
    { label: 'Running', count: totals.running, Icon: CirclePlay, tone: 'running' },
    { label: 'Need attention', count: attentionCount, Icon: CircleAlert, tone: 'attention' },
    { label: 'Ports configured', count: portApplications.length, Icon: Network, tone: 'ports' },
  ]
  const healthSummary = attentionCount > 0
    ? `${attentionCount} ${attentionCount === 1 ? 'service needs' : 'services need'} attention`
    : totals.starting > 0
      ? `${totals.starting} ${totals.starting === 1 ? 'service is' : 'services are'} starting`
      : totals.running === applications.length
        ? 'All services are running'
        : `${totals.running} of ${applications.length} services running`

  return <section aria-labelledby="workspace-summary">
    <div className="overview-summary-heading">
      <div className="overview-summary-copy">
        <span className="overview-eyebrow">WORKSPACE OVERVIEW</span>
        <h2 id="workspace-summary" tabIndex={-1}>Service health</h2>
        {workspace && <p>{workspace.name} · Current process status</p>}
      </div>
      {applications.length > 0 && (
        <span className={`overview-health-pill${attentionCount ? ' is-attention' : totals.starting ? ' is-starting' : ''}`}>
          <span aria-hidden="true" />
          {healthSummary}
        </span>
      )}
      {workspace && <Button size="sm" variant="outline" onClick={onShowServices}><Server /> Manage services</Button>}
    </div>
    {applications.length > 0 ? <>
      <dl className="overview-metrics" aria-label="Workspace statistics">
        {metrics.map(({ label, count, Icon, tone }) => <div className="metric overview-metric" data-tone={tone} key={label}>
          <dt><span>{label}</span><span className="overview-metric-icon"><Icon aria-hidden="true" /></span></dt>
          <dd>{count}</dd>
        </div>)}
      </dl>
      <section className="panel overview-ports" aria-labelledby="overview-ports-heading">
        <div className="panel-heading">
          <h3 id="overview-ports-heading">Service ports</h3>
          <span className="overview-ports-count">{portApplications.length} configured</span>
        </div>
        {portApplications.length > 0 ? (
          <ul className="overview-port-list">
            {portApplications.map((app) => {
              const state = status[app.id]?.status ?? 'stopped'
              return (
                <li className="overview-port-item" key={app.id}>
                  <span className="overview-port-icon" aria-hidden="true"><Server size={16} /></span>
                  <span className="overview-port-name">{app.name}</span>
                  <span className="overview-port-state" data-state={state}>{stateLabels[state]}</span>
                  <code className="overview-port-number">:{app.port}</code>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="overview-ports-empty">No service ports are configured yet.</p>
        )}
      </section>
      <div className="overview-charts">
        <ServiceChart title="Services by status" id="overview-status-chart" total={applications.length}
          rows={(Object.keys(stateLabels) as Array<keyof typeof stateLabels>).map((key) => ({ label: stateLabels[key], count: totals[key], color: key }))} />
        <ServiceChart title="Services by command type" id="overview-type-chart" total={applications.length}
          rows={serviceTypes.filter((type) => types.has(type)).map((label) => ({ label, count: types.get(label) ?? 0 }))} />
      </div>
    </> : loaded && <div className="panel empty-state">
      <div className="empty-icon"><Server size={22} /></div>
      <h3>{workspace ? 'No services configured' : 'Choose a workspace folder'}</h3>
      <p>{workspace ? 'Add a service to see its status here.' : 'Add a workspace to track its services here.'}</p>
    </div>}
  </section>
}
