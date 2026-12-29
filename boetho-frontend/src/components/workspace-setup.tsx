import { useRef, useState } from 'react'
import type { Application, Desktop, ProcessStatus, Workspace } from '../model'
import { errorText } from '../model'
import { serviceDetail, servicePort, startServices, working } from '../workspace-view'
import { Modal } from './dialog'
import { ServiceRecoveryButton } from './service-recovery-button'
import { SetupEnvironment } from './setup-environment'
import { Button } from './ui/button'
import './workspace-setup.css'

export type SetupSelection = {
  applications: Application[]
  liveOnly?: number
  warning?: string
}

type SetupProps = {
  desktop: Desktop
  workspace: Workspace
  selection: SetupSelection
  status: Record<string, ProcessStatus>
  onClose: () => void
  onLogs: (id: number) => void
}

function validPath(value: string) {
  return value.length <= 512 && /^\/(?!\/)[\w./~-]*$/.test(value) &&
    new URL(value, 'http://127.0.0.1').pathname === value
}

type StopResult = { text: string; error?: boolean }

export function WorkspaceSetup({ desktop, workspace, selection, status, onClose, onLogs }: SetupProps) {
  const { applications, liveOnly, warning } = selection
  const sites = workspace.applications.filter(app => servicePort(app.port, status[app.id]) && !app.command.includes('artisan reverb:start'))
  const choices = sites.filter(app => applications.some(selected => selected.id === app.id))
  const suggested = choices.find(app => app.name.endsWith('· Frontend')) ?? choices[0]
  const [siteId, setSiteId] = useState(liveOnly ?? suggested?.id)
  const [entry, setEntry] = useState('/')
  const [health, setHealth] = useState<Record<number, string>>({})
  const [changes, setChanges] = useState<string[] | undefined>(liveOnly ? [] : undefined)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [failedId, setFailedId] = useState<number>()
  const [started, setStarted] = useState<Application[]>()
  const [stops, setStops] = useState<Record<number, StopResult>>({})
  const migrating = new Set(busy ? started?.filter(app => status[app.id]?.reason === 'migrating').map(app => app.id) : [])
  const review = useRef<HTMLHeadingElement>(null)
  const site = sites.find(app => app.id === siteId)
  const dependencies = Object.keys(health).map(Number)
  const invalid = !validPath(entry) || Object.values(health).some(path => !validPath(path))
  const launch = workspace.applications.filter(app => dependencies.includes(app.id) || applications.some(selected => selected.id === app.id))
  const starting = launch.filter(app => !working(status[app.id]))

  function dismiss() {
    if (!busy && (!dirty || window.confirm('Discard unsaved environment edits? The workspace and saved files will stay on disk.'))) onClose()
  }

  async function stop(id: number) {
    const request = { text: 'Stopping startup…' }
    setStops(current => ({ ...current, [id]: request }))
    let result: StopResult
    try {
      await desktop.stop(id)
      result = { text: 'Startup stopped.' }
    } catch (failure) {
      result = { error: true, text: `Could not stop startup. ${errorText(failure)}` }
    }
    setStops(current => current[id] === request ? { ...current, [id]: result } : current)
  }

  async function finish() {
    if (busy || !site || invalid) return
    setStops({})
    setStarted(undefined)
    setBusy(true)
    setError('')
    setFailedId(undefined)
    try {
      let independentIssue = ''
      if (!liveOnly) {
        const before = await desktop.getStatus()
        const targets = launch.filter(app => !working(before[app.id]))
        setStarted(targets)
        const results = await startServices(targets, workspace.path, desktop)
        const latest = await desktop.getStatus()
        const failures = targets.flatMap((app, i) => {
          const result = results[i]
          if (result.status === 'rejected') return [{ app, problem: errorText(result.reason) }]
          if (!working(latest[app.id])) return [{ app, problem: latest[app.id]?.message ?? 'Startup failed.' }]
          return []
        })
        if (failures.length) {
          setFailedId(failures[0].app.id)
          const message = failures.map(({ app, problem }) => `${app.name}: ${problem}`).join('\n')
          if (failures.some(({ app }) => app.id === site.id || dependencies.includes(app.id))) throw new Error(message)
          independentIssue = message
        }
      }
      await desktop.openLive(workspace.path, { id: site.id, entry, dependencies, health })
      if (independentIssue) {
        setError(`Live page opened. Check these services separately:\n${independentIssue}`)
        setBusy(false)
        return
      }
      onClose()
    } catch (failure) {
      setError(errorText(failure))
      setBusy(false)
    }
  }

  return <Modal title={liveOnly ? 'Open live page' : changes ? 'Review setup' : 'Environment'}
    description={liveOnly ? 'Keep this browser tab open to follow branch switches.' : `${workspace.name} is saved. Resume setup anytime from Services.`}
    onClose={dismiss}>
    <div className="workspace-setup" onFocus={event => event.target.scrollIntoView({ block: 'nearest' })}>
      {warning && <p role="alert">{warning}</p>}
      {!liveOnly && choices.length > 0 && <label>Live page
        <select value={siteId} disabled={busy || dirty || !!changes} onChange={event => setSiteId(Number(event.target.value))}>
          {choices.map(app => <option key={app.id} value={app.id}>{app.name} · :{servicePort(app.port, status[app.id])}</option>)}
        </select>
      </label>}
      {!changes ? <>
        <SetupEnvironment desktop={desktop} workspace={workspace} applications={workspace.applications} siteId={siteId}
          onBusy={setBusy} onDirty={setDirty} onContinue={summary => {
            setChanges(summary)
            setDirty(false)
            requestAnimationFrame(() => review.current?.focus())
          }} />
        <Button size="sm" variant="ghost" onClick={dismiss} disabled={busy}>Finish later</Button>
      </> : <>
        <h3 tabIndex={-1} ref={review}>{liveOnly ? site?.name : 'Services and files'}</h3>
        {!liveOnly && <ul>
          {launch.map(app => {
            const state = status[app.id]
            const progress = migrating.has(app.id)
            const result = stops[app.id]
            const message = result?.text ?? (progress ? serviceDetail(state) : undefined)
            return <li key={app.id}>
              <h4 id={`setup-service-${app.id}`} tabIndex={-1}>
                {app.name} · {app.port ? `:${app.port}` : 'No saved port'}
                {working(state) && state.reason !== 'migrating' && ' · Already active'}
              </h4>
              <code>{app.command}</code>
              <div className="setup-migration">
                <span role="status" aria-atomic="true" className={result?.error ? 'form-error' : undefined}>
                  {message && <><span className="sr-only">{app.name}: </span>{message}</>}
                </span>
                {progress && <ServiceRecoveryButton name={app.name} state={state} focusId={`setup-service-${app.id}`}
                  disabled={!!result && !result.error} onClick={() => void stop(app.id)} />}
              </div>
            </li>
          })}
          {changes.map((text, i) => <li key={i}>{text}</li>)}
        </ul>}
        {site ? <>
          <label>Entry path on port {servicePort(site.port, status[site.id])}
            <input value={entry} onChange={event => setEntry(event.target.value)} disabled={busy} maxLength={512}
              aria-invalid={!validPath(entry)} aria-describedby={!validPath(entry) ? 'entry-error' : undefined} />
          </label>
          {!validPath(entry) && <p className="form-error" role="alert" id="entry-error">Enter a local path such as /login without a query or fragment.</p>}
          {sites.length > 1 && <fieldset disabled={busy}>
            <legend>Wait for other HTTP services</legend>
            <p>Select only required services. {liveOnly ? 'Start them first.' : 'Selected dependencies will also start.'} Use a safe path that returns success without signing in.</p>
            {sites.filter(app => app !== site).map(app => <div key={app.id}>
              <label><input type="checkbox" checked={app.id in health}
                disabled={!(app.id in health) && (dependencies.length >= 8 || (!!liveOnly && !working(status[app.id])))}
                onChange={event => {
                  const next = { ...health }
                  if (event.target.checked) next[app.id] = app.command.startsWith('php artisan serve') ? '/up' : '/'
                  else delete next[app.id]
                  setHealth(next)
                }} /> {app.name} · :{app.port}</label>
              {app.id in health && <>
                <input aria-label={`Health path for ${app.name}`} value={health[app.id]}
                  aria-invalid={!validPath(health[app.id])}
                  aria-describedby={!validPath(health[app.id]) ? `health-error-${app.id}` : undefined}
                  onChange={event => setHealth({ ...health, [app.id]: event.target.value })} maxLength={512} />
                {!validPath(health[app.id]) && <p className="form-error" id={`health-error-${app.id}`} role="alert">
                  Enter a local health path such as /up without a query or fragment.
                </p>}
              </>}
            </div>)}
          </fieldset>}
          <p>The live tab returns to the entry path after a switch. Sites that block embedding can open directly.</p>
        </> : <p>Configure a web service with a port in Services to open a live page.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <p role="status" className={!busy ? 'sr-only' : undefined}>
          {busy && (migrating.size ? 'Stopping a migration may leave partial database changes.' : 'Waiting for the managed site…')}
        </p>
        <div className="modal-actions">
          {failedId && <Button variant="outline" onClick={() => { onClose(); onLogs(failedId) }}>View logs</Button>}
          <Button variant="outline" disabled={busy} onClick={dismiss}>{liveOnly ? 'Cancel' : started ? 'Close' : 'Finish without starting'}</Button>
          {site && !error.startsWith('Live page opened.') && <Button disabled={busy || invalid} onClick={event => {
            if (document.activeElement === event.currentTarget) review.current?.focus()
            void finish()
          }}>
            {error ? 'Retry' : liveOnly || !starting.length ? 'Open live page' : 'Start & open live page'}
          </Button>}
        </div>
      </>}
    </div>
  </Modal>
}
