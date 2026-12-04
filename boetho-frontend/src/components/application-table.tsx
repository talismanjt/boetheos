import { ArrowUpRight, FileCog, GitBranch, Pencil, Play, Server, Square, Trash2, X } from 'lucide-react'
import type { Application, ProcessStatus } from '../model'
import { working } from '../workspace-view'
import { Button } from './ui/button'

const labels: Record<ProcessStatus['status'], string> = {
  starting: 'Starting', running: 'Running', stopped: 'Stopped', failed: 'Failed', conflict: 'Port in use',
}

export function ApplicationTable({
  applications,
  status,
  pending,
  busy,
  checked,
  gitLabels,
  onCheck,
  onCheckAll,
  onBatch,
  onViewLogs,
  onRun,
  onOpen,
  onGit,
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
  onCheckAll: (checked: boolean) => void
  onBatch: (start: boolean) => void
  onViewLogs: (application: Application) => void
  onRun: (application: Application) => void
  onOpen: (port: number) => void
  onGit: (application: Application) => void
  onEnvironment: (application: Application) => void
  onEdit: (application: Application) => void
  onRemove: (application: Application) => void
}) {
  const allChecked = checked.size === applications.length
  const canStart = applications.some((app) => checked.has(app.id) && !working(status[app.id]))
  const canStop = applications.some((app) => checked.has(app.id) && working(status[app.id]))

  return (
    <>
      {checked.size > 0 && (
        <div className="application-batch">
          <span role="status">{checked.size} selected</span>
          <Button variant="outline" size="sm" disabled={busy || !canStart} onClick={() => onBatch(true)}><Play /> Start selected</Button>
          <Button variant="outline" size="sm" disabled={busy || !canStop} onClick={() => onBatch(false)}><Square /> Stop selected</Button>
          <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={() => onCheckAll(false)} disabled={busy}><X /></Button>
        </div>
      )}
      <div className="application-table-scroll" tabIndex={0} role="region" aria-label="Applications table">
        <table className="application-table">
          <thead>
            <tr>
              <th scope="col">
                <input
                  aria-label="Select all applications"
                  type="checkbox"
                  checked={allChecked}
                  disabled={busy}
                  ref={(input) => { if (input) input.indeterminate = checked.size > 0 && !allChecked }}
                  onChange={(event) => onCheckAll(event.target.checked)}
                />
              </th>
              <th scope="col">Application</th>
              <th scope="col">Port</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {applications.map((app) => {
              const state = status[app.id]
              const isWorking = working(state)
              const isPending = pending.setup || pending.batch || pending['process-' + app.id]
              const stateName = state?.status ?? 'stopped'
              return (
                <tr key={app.id} data-selected={checked.has(app.id)}>
                  <td><input type="checkbox" aria-label={'Select ' + app.name} checked={checked.has(app.id)} disabled={busy} onChange={(event) => onCheck(app.id, event.target.checked)} /></td>
                  <th scope="row">
                    <div className="application-identity">
                      <span className="application-icon" aria-hidden="true"><Server size={16} /></span>
                      <div className="application-label">
                        <button type="button" className="application-name" onClick={() => onViewLogs(app)} aria-label={'Show logs for ' + app.name}>
                          <strong>{app.name}</strong>
                        </button>
                        <small className="mono" title={app.command}>{app.command}</small>
                        {gitLabels[app.id] && <small>{gitLabels[app.id]}</small>}
                      </div>
                    </div>
                  </th>
                  <td className="port mono">{app.port ?? '—'}</td>
                  <td>
                    <span className={'status ' + stateName}><span aria-hidden="true" />{labels[stateName]}</span>
                    {state?.message && <small className="application-issue">{state.message}</small>}
                  </td>
                  <td>
                    <div className="application-actions">
                      <Button variant="outline" size="icon" className="application-run" aria-label={(isWorking ? 'Stop ' : 'Start ') + app.name} title={isWorking ? 'Stop' : 'Start'} disabled={isPending} onClick={() => onRun(app)}>
                        {isWorking ? <Square /> : <Play />}
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={'Open ' + app.name} title="Open in browser" disabled={state?.status !== 'running' || !app.port} onClick={() => { if (app.port) onOpen(app.port) }}>
                        <ArrowUpRight />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={'Edit .env for ' + app.name} title="Edit environment" onClick={() => onEnvironment(app)}><FileCog /></Button>
                      <Button variant="ghost" size="icon" aria-label={'Compare Git upstream for ' + app.name} title={pending['git-' + app.id] ? 'Comparing Git upstream…' : 'Compare Git upstream'} disabled={pending['git-' + app.id]} onClick={() => onGit(app)}><GitBranch /></Button>
                      <Button variant="ghost" size="icon" aria-label={'Edit ' + app.name} title="Edit application" disabled={isWorking || isPending} onClick={() => onEdit(app)}><Pencil /></Button>
                      <Button variant="ghost" size="icon" className="danger-icon" aria-label={'Remove ' + app.name} title="Remove application" disabled={isWorking || isPending} onClick={() => onRemove(app)}><Trash2 /></Button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
