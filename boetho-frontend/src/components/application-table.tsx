import { Fragment, useState } from 'react'
import { Database, ExternalLink } from 'lucide-react'
import { ArrowUpRight, ChevronLeft, ChevronRight, FileCog, GitBranch, GitPullRequestArrow, MoreHorizontal, Pencil, Play, Search, Server, Square, SquareTerminal, Trash2, X } from 'lucide-react'
import type { Application, ProcessStatus } from '../model'
import { serviceDetail, serviceLabel, servicePort, working } from '../workspace-view'
import { ServiceRecoveryButton } from './service-recovery-button'
import { Button } from './ui/button'

const pageSize = 25

export function ApplicationTable({
  applications,
  status,
  pending,
  busy,
  checked,
  gitLabels,
  onCheck,
  onCheckPage,
  onClear,
  onBatch,
  onViewLogs,
  onFreePort,
  onRun,
  onOpen,
  onLive,
  onRetryLive,
  onTerminal,
  onExternal,
  onDatabase,
  onGit,
  onSwitchBranch,
  onEnvironment,
  onEdit,
  onRemove,
}: {
  applications: Application[]
  status: Record<string, ProcessStatus>
  pending: Record<string, boolean>
  busy: boolean
  checked: Set<number>
  gitLabels: Record<number, string>
  onCheck: (id: number, checked: boolean) => void
  onCheckPage: (ids: number[], checked: boolean) => void
  onClear: () => void
  onBatch: (start: boolean) => void
  onViewLogs: (id: number) => void
  onFreePort: (id: number, port: number) => void
  onRun: (application: Application) => void
  onOpen: (port: number) => void
  onLive: (app: Application) => void
  onRetryLive: (id: number) => void
  onTerminal: (application: Application) => void
  onExternal: (application: Application) => void
  onDatabase: (application: Application) => void
  onGit: (application: Application) => void
  onSwitchBranch: (application: Application) => void
  onEnvironment: (application: Application) => void
  onEdit: (application: Application) => void
  onRemove: (application: Application) => void
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [openActionsId, setOpenActionsId] = useState<number>()
  const query = search.trim().toLowerCase()
  const results = query ? applications.filter((app) => [app.name, app.path, app.command, String(servicePort(app.port, status[app.id]) ?? '')]
    .some((value) => value.toLowerCase().includes(query))) : applications
  const lastPage = Math.max(0, Math.ceil(results.length / pageSize) - 1)
  const currentPage = Math.min(page, lastPage)
  const offset = currentPage * pageSize
  const visible = results.slice(offset, offset + pageSize)
  const allChecked = visible.length > 0 && visible.every((app) => checked.has(app.id))
  const someChecked = visible.some((app) => checked.has(app.id))
  const canStart = applications.some((app) => checked.has(app.id) && !working(status[app.id]))
  const canStop = applications.some((app) => checked.has(app.id) && working(status[app.id]))

  return (
    <>
      <div className="application-list-toolbar">
        <label className="application-search"><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search services" placeholder="Search services" value={search} onChange={(event) => {
            setSearch(event.target.value)
            setPage(0)
            setOpenActionsId(undefined)
          }} />
        </label>
        <span role="status">{visible.length ? `${offset + 1}–${offset + visible.length} of ${results.length}` : '0 matching services'}</span>
        {lastPage > 0 && <div className="application-pagination" role="group" aria-label="Service pages">
          <Button variant="outline" size="icon" aria-label="Previous page" disabled={currentPage === 0} onClick={() => { setPage(currentPage - 1); setOpenActionsId(undefined) }}><ChevronLeft /></Button>
          <Button variant="outline" size="icon" aria-label="Next page" disabled={currentPage === lastPage} onClick={() => { setPage(currentPage + 1); setOpenActionsId(undefined) }}><ChevronRight /></Button>
        </div>}
      </div>
      {checked.size > 0 && (
        <div className="application-batch">
          <span role="status">{checked.size} selected</span>
          <Button variant="outline" size="sm" disabled={busy || !canStart} onClick={() => onBatch(true)}><Play /> Start selected</Button>
          <Button variant="outline" size="sm" disabled={busy || !canStop} onClick={() => onBatch(false)}><Square /> Stop selected</Button>
          <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={onClear} disabled={busy}><X /></Button>
        </div>
      )}
      {visible.length ? <div className="application-table-scroll" tabIndex={0} role="region" aria-label="Services table">
        <table className="application-table">
          <thead>
            <tr>
              <th scope="col">
                <input
                  aria-label="Select all services on this page"
                  type="checkbox"
                  checked={allChecked}
                  disabled={busy}
                  ref={(input) => { if (input) input.indeterminate = someChecked && !allChecked }}
                  onChange={(event) => onCheckPage(visible.map((app) => app.id), event.target.checked)}
                />
              </th>
              <th scope="col">Service</th>
              <th scope="col">Port</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((app) => {
              const state = status[app.id]
              const isWorking = working(state)
              const isPending = pending.setup || pending.batch || pending['process-' + app.id] || pending['stop-' + app.id]
              const migrating = state?.reason === 'migrating'
              const runLabel = isWorking ? 'Stop' : 'Start'
              const logsId = `service-logs-${app.id}`
              const stateName = state?.status ?? 'stopped'
              const detail = serviceDetail(state, app.port) || state?.live
              const effectivePort = servicePort(app.port, state)
              const occupiedPort = state?.reason === 'port-in-use' ? state.port : null
              const actionsId = `service-actions-${app.id}`
              const actionsOpen = openActionsId === app.id
              return (
                <Fragment key={app.id}>
                <tr data-selected={checked.has(app.id)}>
                  <td><input type="checkbox" aria-label={'Select ' + app.name} checked={checked.has(app.id)} disabled={busy} onChange={(event) => onCheck(app.id, event.target.checked)} /></td>
                  <th scope="row">
                    <div className="application-identity">
                      <span className="application-icon" aria-hidden="true"><Server size={16} /></span>
                      <div className="application-label">
                        <button type="button" id={logsId} className="application-name" onClick={() => onViewLogs(app.id)} aria-label={'Show logs for ' + app.name}>
                          <strong>{app.name}</strong>
                        </button>
                        <small className="mono" title={app.command}>{app.command}</small>
                        {gitLabels[app.id] && <small>{gitLabels[app.id]}</small>}
                      </div>
                    </div>
                  </th>
                  <td className="port mono">{effectivePort ?? '—'}</td>
                  <td>
                    <span className={'status ' + stateName} aria-describedby={detail ? `service-detail-${app.id}` : undefined}>
                      <span aria-hidden="true" />{serviceLabel(state)}
                    </span>
                  </td>
                  <td>
                    <div className="application-actions">
                      {migrating ? <ServiceRecoveryButton name={app.name} state={state} focusId={logsId} iconId={`service-run-${app.id}`}
                        disabled={pending['stop-' + app.id]} onClick={() => onRun(app)} /> :
                      <Button variant="outline" size="icon" id={`service-run-${app.id}`} className="application-run"
                        aria-label={`${runLabel} ${app.name}`} title={runLabel} disabled={isPending} onClick={event => {
                          if (document.activeElement === event.currentTarget) document.getElementById(logsId)?.focus()
                          onRun(app)
                        }}>
                        {isWorking ? <Square /> : <Play />}
                      </Button>}
                      <Button variant="ghost" size="icon" aria-label={'Open terminal for ' + app.name} title="Open terminal" disabled={pending['terminal-' + app.id]} onClick={() => onTerminal(app)}>
                        <SquareTerminal />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={'Open ' + app.name} title="Open in browser" disabled={state?.status !== 'running' || !effectivePort} onClick={() => { if (effectivePort) onOpen(effectivePort) }}>
                        <ArrowUpRight />
                      </Button>
                      <Button variant={actionsOpen ? 'outline' : 'ghost'} size="icon" aria-label={'More actions for ' + app.name} title="More actions"
                        aria-expanded={actionsOpen} aria-controls={actionsId}
                        onClick={() => setOpenActionsId(actionsOpen ? undefined : app.id)}><MoreHorizontal /></Button>
                    </div>
                  </td>
                </tr>
                {detail && <tr className="service-detail"><td colSpan={5}>
                  <div>
                    <span id={`service-detail-${app.id}`}>{detail}</span>
                    {state?.reason === 'migration' && <ServiceRecoveryButton name={app.name} state={state}
                      disabled={isPending} focusId={logsId} onClick={() => onRun(app)} />}
                    {state?.live && state.status === 'running' && <Button variant="outline" size="sm"
                      aria-label={`Retry live page for ${app.name}`} disabled={pending['live-' + app.id]}
                      onClick={event => {
                        if (document.activeElement === event.currentTarget) document.getElementById(logsId)?.focus()
                        onRetryLive(app.id)
                      }}>Retry live page</Button>}
                    {(state?.message || state?.live) && <Button variant="outline" size="sm"
                      aria-label={`View logs for ${state.ownerId ? 'the active service blocking ' : ''}${app.name}`}
                      onClick={() => onViewLogs(state.ownerId ?? app.id)}>View logs</Button>}
                    {occupiedPort && (
                      <Button variant="destructive" size="sm" aria-label={`Free port ${occupiedPort} for ${app.name}`} disabled={isPending || pending['free-' + app.id]}
                        onClick={() => onFreePort(app.id, occupiedPort)}>Free port</Button>
                    )}
                  </div>
                </td></tr>}
                <tr className="application-action-row" hidden={!actionsOpen}>
                  <td colSpan={5}>
                    <div id={actionsId} role="group" aria-label={'More actions for ' + app.name}>
                      {effectivePort && !app.command.includes('artisan reverb:start') &&
                        <Button variant="ghost" size="sm" disabled={state?.status !== 'running'} onClick={() => onLive(app)}><ArrowUpRight /> Open live page</Button>}
                      <Button variant="ghost" size="sm" onClick={() => onEnvironment(app)}><FileCog /> Environment</Button>
                      <Button variant="ghost" size="sm" onClick={() => onDatabase(app)}><Database /> Databases</Button>
                      <Button variant="ghost" size="sm" onClick={() => onExternal(app)}><ExternalLink /> External terminal</Button>
                      <Button variant="ghost" size="sm" onClick={() => onSwitchBranch(app)}><GitBranch /> Switch branch</Button>
                      <Button variant="ghost" size="sm" disabled={pending['git-' + app.id]} onClick={() => onGit(app)}><GitPullRequestArrow /> {pending['git-' + app.id] ? 'Comparing…' : 'Compare Git'}</Button>
                      <Button variant="ghost" size="sm" disabled={isWorking || isPending} onClick={() => onEdit(app)}><Pencil /> Edit service</Button>
                      <Button variant="ghost" size="sm" className="danger-icon" disabled={isWorking || isPending} onClick={() => onRemove(app)}><Trash2 /> Remove service</Button>
                    </div>
                  </td>
                </tr>
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div> : <div className="empty-state"><h3>No matching services</h3><p>Search by name, path, startup command, or port.</p></div>}
    </>
  )
}
