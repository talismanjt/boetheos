import { Activity, ArrowRight, ChartNoAxesColumnIncreasing, FolderPlus, Gauge, Play, Server, Square } from 'lucide-react'
import type { ProcessStatus, Workspace } from '../model'
import { moduleCards } from './module-registry'
import type { ModuleId } from './module-registry'
import { Button } from './ui/button'
import './module-home.css'

function ModuleIllustration({ id }: { id: ModuleId }) {
  switch (id) {
    case 'databases':
      return <span className="module-window module-database-preview">
        <span className="module-window-bar"><i /><i /><i /></span>
        <span /><span /><span /><span />
      </span>
    case 'overview':
      return (
        <span className="module-window module-dashboard">
          <span className="module-window-bar"><i /><i /><i /></span>
          <span className="module-dashboard-items"><i /><i /><i /></span>
          <span className="module-dashboard-chart">
            <ChartNoAxesColumnIncreasing />
            <span><i /><i /><i /><i /><i /></span>
          </span>
        </span>
      )
    case 'applications':
      return (
        <span className="module-rack">
          <i><b /><b /><b /></i>
          <i><b /><b /><b /></i>
          <i><b /><b /><b /></i>
        </span>
      )
    case 'logs':
      return (
        <span className="module-window module-terminal-preview">
          <span className="module-window-bar"><i /><i /><i /></span>
          <span className="module-terminal-lines">
            <i /><i /><i /><i /><i />
          </span>
        </span>
      )
    case 'architecture':
      return (
        <span className="module-tree">
          <i />
          <span><i /><i /><i /></span>
        </span>
      )
    case 'documents':
      return (
        <span className="module-document">
          <i /><i /><i /><i /><i />
        </span>
      )
    case 'git':
      return (
        <span className="module-window module-commit-preview">
          <span className="module-window-bar"><i /><i /><i /></span>
          <span className="module-commit-graph"><i /><i /><i /><i /><i /></span>
        </span>
      )
  }
}

export function ModuleHome({
  workspace,
  loaded,
  status,
  setupActive,
  setupBusy,
  onOpen,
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
  onOpen: (module: ModuleId) => void
  onAddWorkspace: () => void
  onToggleSetup: () => void
  onManageServices: () => void
  shortcuts?: React.ReactNode
}) {
  const applications = workspace?.applications ?? []
  const running = applications.filter((app) => status[app.id]?.status === 'running').length
  const attention = applications.filter((app) => {
    const state = status[app.id]?.status
    return state === 'failed' || state === 'conflict'
  }).length
  const configuredPorts = applications.filter((app) => typeof app.port === 'number' && Number.isInteger(app.port)).length

  return (
    <section className="module-home" aria-labelledby="module-home-heading">
      <div className="module-home-heading">
        <h1 id="module-home-heading" tabIndex={-1}>Home</h1>
        <p>{loaded && !workspace ? 'Add a workspace to start managing your local services.' : 'Your local development workspace, at a glance.'}</p>
      </div>
      <section className="home-workspace" aria-labelledby="home-workspace-heading">
        <div className="home-workspace-main">
          <div className="home-workspace-icon" aria-hidden="true">{workspace ? <Gauge /> : <FolderPlus />}</div>
          <div className="home-workspace-copy">
            <span className="home-workspace-eyebrow">{workspace ? 'CURRENT WORKSPACE' : 'GET STARTED'}</span>
            <h2 id="home-workspace-heading">{workspace?.name ?? (loaded ? 'Add your first workspace' : 'Loading workspace…')}</h2>
            <p>{workspace
              ? applications.length
                ? `${running} of ${applications.length} services running · ${configuredPorts} configured ports${attention ? ` · ${attention} need attention` : ''}`
                : 'No services configured yet. Scan this folder to discover project services.'
              : loaded ? 'Choose a project folder to discover and manage its services.' : 'Restoring your saved workspace.'}</p>
          </div>
          <Activity className="home-workspace-watermark" aria-hidden="true" />
        </div>
        <div className="home-workspace-actions">
          {workspace ? (
            <>
              <Button variant="outline" onClick={onManageServices}><Server /> Manage services</Button>
              <Button disabled={!applications.length || setupBusy} onClick={onToggleSetup}>
                {setupActive ? <Square /> : <Play />}
                {setupBusy ? (setupActive ? 'Stopping setup…' : 'Starting setup…') : setupActive ? 'Stop setup' : 'Start setup'}
              </Button>
            </>
          ) : (
            <Button disabled={!loaded} onClick={onAddWorkspace}><FolderPlus /> Add workspace</Button>
          )}
        </div>
      </section>
      {shortcuts}
      <div className="module-home-tools-heading">
        <div>
          <h2>Workspace tools</h2>
          <p>Open logs, tables, files and Git for this workspace.</p>
        </div>
      </div>
      <ul className="module-home-grid" role="list" aria-label="Workspace modules">
        {moduleCards.map(({ id, label, icon: Icon, description }) => (
          <li key={id} className={`module-card module-tile module-tile-${id}`}>
            <span className="module-card-art" aria-hidden="true">
              <span className="module-card-icon"><Icon /></span>
              <ModuleIllustration id={id} />
            </span>
            <div className="module-card-copy">
              <div>
                <h2 className="module-card-title">
                  <button id={`module-card-${id}`} className="module-card-trigger" type="button"
                    aria-describedby={`module-description-${id}`} onClick={() => onOpen(id)}>{label}</button>
                </h2>
                <p id={`module-description-${id}`} className="module-card-description">{description}</p>
              </div>
              <span className="module-card-arrow" aria-hidden="true"><ArrowRight /></span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
