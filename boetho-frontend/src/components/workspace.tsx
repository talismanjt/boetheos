import { useEffect, useState } from 'react'
import {
  ArrowUpRight, CirclePause, CirclePlay, FileCog, Folder, FolderOpen, GitBranch, LayoutDashboard,
  LogOut, Moon, Pencil, Play, Plus, Server, Settings, Square, SquareTerminal, Sun, Trash2,
} from 'lucide-react'
import type {
  Application, ApplicationFields, Desktop, GitStatus, ProcessStatus, Session, Workspace,
} from '../model'
import { errorText } from '../model'
import { ApplicationEditor } from './application-editor'
import { Brand } from './brand'
import { EnvironmentEditor } from './environment-editor'
import { Modal } from './dialog'
import { LogPanel } from './log-panel'
import { Button } from './ui/button'

const navigation = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'applications', label: 'Applications', icon: Server },
  { key: 'logs', label: 'Logs', icon: SquareTerminal },
  { key: 'settings', label: 'Settings', icon: Settings },
] as const

type Page = typeof navigation[number]['key']
type Editor = { application?: Application; fields: ApplicationFields }
type Removal = { kind: 'workspace'; workspace: Workspace } | { kind: 'application'; application: Application }

const pageTitle: Record<Page, [string, string]> = {
  overview: ['Overview', 'Manage your local applications from one workspace.'],
  applications: ['Applications', 'Configure the development servers in this workspace.'],
  logs: ['Logs', 'Follow application output and diagnose startup issues.'],
  settings: ['Settings', 'Manage your appearance, workspaces, and account.'],
}

const labels: Record<ProcessStatus['status'], string> = {
  starting: 'Starting', running: 'Running', stopped: 'Stopped', failed: 'Failed', conflict: 'Port in use',
}

function working(status?: ProcessStatus) {
  return status?.status === 'running' || status?.status === 'starting'
}

function Status({ state }: { state?: ProcessStatus }) {
  const status = state?.status ?? 'stopped'
  return <span className={'status ' + status} title={state?.message}><span />{labels[status]}</span>
}

function gitLabel(result: GitStatus) {
  if (result.status === 'unavailable') return 'Git check unavailable'
  if (result.ahead && result.behind) return `${result.ahead} ahead, ${result.behind} behind`
  if (result.behind) return `${result.behind} behind`
  if (result.ahead) return `${result.ahead} ahead`
  return 'Up to date'
}

export function WorkspaceScreen({
  desktop,
  session,
  theme,
  onThemeChange,
  onSignOut,
  onOpenBackend,
}: {
  desktop: Desktop
  session: Session
  theme: 'dark' | 'light'
  onThemeChange: () => void
  onSignOut: () => void
  onOpenBackend: () => void
}) {
  const [page, setPage] = useState<Page>('overview')
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [activeId, setActiveId] = useState<number>(() => Number(localStorage.getItem('boetho.workspace.' + session.user.id)))
  const [selection, setSelection] = useState<number>()
  const [status, setStatus] = useState<Record<string, ProcessStatus>>({})
  const [discoveries, setDiscoveries] = useState<Record<number, ApplicationFields[]>>({})
  const [updates, setUpdates] = useState<Record<number, GitStatus>>({})
  const [applicationUpdates, setApplicationUpdates] = useState<Record<number, GitStatus>>({})
  const [editor, setEditor] = useState<Editor>()
  const [environment, setEnvironment] = useState<{ workspacePath: string; projectPath: string }>()
  const [removal, setRemoval] = useState<Removal>()
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [loaded, setLoaded] = useState(false)

  const workspace = workspaces.find((entry) => entry.id === activeId) ?? workspaces[0]
  const apps = workspace?.applications ?? []
  const selectedApp = apps.find((item) => item.id === selection) ?? apps.find((item) => working(status[item.id])) ?? apps[0]
  const candidates = (discoveries[workspace?.id] ?? []).filter((candidate) => !apps.some((item) => item.path === candidate.path))
  const isWatching = apps.some((item) => working(status[item.id]) || pending['process-' + item.id])
  const runningCount = apps.filter((item) => status[item.id]?.status === 'running').length
  const stoppedCount = apps.filter((item) => !status[item.id] || status[item.id]?.status === 'stopped').length
  const git = workspace && updates[workspace.id]

  function selectWorkspace(id: number) {
    setActiveId(id)
    localStorage.setItem('boetho.workspace.' + session.user.id, String(id))
  }

  function startEdit(application?: Application, initial?: ApplicationFields) {
    if (!workspace) return
    setEditor({ application, fields: application ?? initial ?? { name: '', path: workspace.path, command: '', port: null } })
  }

  async function runAction(key: string, action: () => Promise<void>, success?: string) {
    setPending((current) => ({ ...current, [key]: true }))
    setNotice(undefined)
    try {
      await action()
      if (success) setNotice({ text: success })
    } catch (failure) {
      setNotice({ text: errorText(failure), error: true })
    } finally {
      setPending((current) => ({ ...current, [key]: false }))
    }
  }

  async function reload() {
    const result = await desktop.request<{ workspaces: Workspace[] }>('/api/workspaces', { token: session.token })
    setWorkspaces(result.workspaces)
    setLoaded(true)
  }

  useEffect(() => {
    let active = true
    void desktop.request<{ workspaces: Workspace[] }>('/api/workspaces', { token: session.token })
      .then((result) => { if (active) { setWorkspaces(result.workspaces); setLoaded(true) } })
      .catch((error: unknown) => { if (active) setNotice({ text: errorText(error), error: true }) })
    return () => { active = false }
  }, [desktop, session.token])

  useEffect(() => {
    let active = true
    let reading = false
    async function refresh() {
      if (reading) return
      reading = true
      try {
        const result = await desktop.getStatus()
        if (active) setStatus(result)
      } catch {
        // The last known state is kept while the bridge recovers.
      } finally {
        reading = false
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 900)
    return () => { active = false; window.clearInterval(timer) }
  }, [desktop])

  async function pickWorkspace() {
    const result = await desktop.selectWorkspace()
    if (!result) return

    const existing = workspaces.find((item) => item.path === result.path)
    const saved = existing ?? (await desktop.request<{ workspace: Workspace }>('/api/workspaces', {
      method: 'POST',
      body: { name: result.name, path: result.path },
      token: session.token,
    })).workspace

    if (!existing) {
      setWorkspaces((current) => [...current, { ...saved, applications: saved.applications ?? [] }])
    }
    selectWorkspace(saved.id)
    setDiscoveries((current) => ({ ...current, [saved.id]: result.applications }))
    setPage('overview')
    const missing = result.applications.length === 0 ? 'No supported startup scripts found. You can add an application manually.' : ''
    const text = [missing, result.warning].filter(Boolean).join(' ')
    if (text) setNotice({ text })
  }

  async function saveApplication(fields: ApplicationFields) {
    if (!workspace || !editor) return
    const application = editor.application
    const path = application ? '/api/applications/' + application.id : '/api/workspaces/' + workspace.id + '/applications'
    const projectPath = await desktop.validateProject(workspace.path, fields.path)
    const result = await desktop.request<{ application: Application }>(path, {
      method: application ? 'PATCH' : 'POST',
      body: { ...fields, path: projectPath },
      token: session.token,
    })
    setWorkspaces((current) => current.map((item) => {
      if (item.id !== workspace.id) return item
      const applications = application
        ? item.applications.map((entry) => entry.id === application.id ? result.application : entry)
        : [...item.applications, result.application]
      return { ...item, applications }
    }))
    setSelection(result.application.id)
    setNotice({ text: application ? 'Application updated.' : 'Application added.' })
    setEditor(undefined)
  }

  async function remove() {
    if (!removal) return
    const item = removal
    const path = item.kind === 'workspace'
      ? '/api/workspaces/' + item.workspace.id
      : '/api/applications/' + item.application.id
    await desktop.request(path, { method: 'DELETE', token: session.token })
    setWorkspaces((current) => item.kind === 'workspace'
      ? current.filter((entry) => entry.id !== item.workspace.id)
      : current.map((entry) => ({ ...entry, applications: entry.applications.filter((app) => app.id !== item.application.id) })))
    setRemoval(undefined)
  }

  async function startSetup() {
    if (!workspace) return
    const toStart = apps.filter((app) => !working(status[app.id]) && !pending['process-' + app.id])
    const results = await Promise.allSettled(toStart.map((app) => desktop.start(app, workspace.path)))
    setStatus(await desktop.getStatus())
    const failures = results.flatMap((item, index) => item.status === 'rejected' ? [toStart[index].name + ' — ' + errorText(item.reason)] : [])
    if (failures.length) throw new Error(failures.join('\n'))
  }

  async function refreshGit() {
    if (!workspace) return
    const result = await desktop.checkUpdates(workspace.path, workspace.path)
    setUpdates((current) => ({ ...current, [workspace.id]: result }))
  }

  async function refreshApplicationGit(application: Application) {
    if (!workspace) return
    const result = await desktop.checkUpdates(application.path, workspace.path)
    setApplicationUpdates((current) => ({ ...current, [application.id]: result }))
    setNotice({ text: `${application.name}: ${gitLabel(result)}${result.message ? '. ' + result.message : ''}` })
  }

  async function signOut() {
    const latest = await desktop.getStatus()
    const activeApps = workspaces.flatMap((item) => item.applications).filter((item) => working(latest[item.id]))
    await Promise.all(activeApps.map((item) => desktop.stop(item.id)))
    await desktop.request('/api/auth/logout', { method: 'POST', token: session.token })
    onSignOut()
  }

  function processAction(app: Application) {
    if (!workspace) return
    const key = 'process-' + app.id
    const start = !working(status[app.id])
    void runAction(key, async () => {
      try {
        if (start) await desktop.start(app, workspace.path)
        else await desktop.stop(app.id)
      } finally {
        setStatus(await desktop.getStatus())
      }
    })
  }

  const workspaceButton = (
    <Button variant={workspace ? 'outline' : 'default'} disabled={pending.folder} onClick={() => void runAction('folder', pickWorkspace)}>
      <FolderOpen /> {pending.folder ? 'Opening…' : 'Select Folder'}
    </Button>
  )

  const gitSummary = git ? gitLabel(git) : 'Check updates'

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={onThemeChange}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
          <button className="avatar" type="button" onClick={() => setPage('settings')} aria-label="Account settings" title={session.user.name}>
            {session.user.name.trim().slice(0, 1).toUpperCase() || 'B'}
          </button>
        </div>
      </header>
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="sidebar-workspace">
          <div className="sidebar-label">Workspace</div>
          {workspace ? (
            <div className="workspace-picker">
              <Folder size={15} aria-hidden="true" />
              <select aria-label="Current workspace" value={workspace.id} onChange={(event) => selectWorkspace(Number(event.target.value))}>
                {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
          ) : (
            <button className="workspace-empty" type="button" disabled={pending.folder} onClick={() => void runAction('folder', pickWorkspace)}>
              <FolderOpen size={15} /> Select a folder
            </button>
          )}
        </div>
        <nav>
          {navigation.map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" className={page === key ? 'nav-link nav-active' : 'nav-link'} aria-current={page === key ? 'page' : undefined} onClick={() => setPage(key)}>
              <Icon size={17} />{label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer"><span /><span>Local desktop</span></div>
      </aside>
      <main className="workspace-content" id="main-content">
        <div className="page-heading">
          <div><h1>{pageTitle[page][0]}</h1><p>{pageTitle[page][1]}</p></div>
          {(page === 'overview' || page === 'applications') && (
            <div className="page-actions">
              {workspaceButton}
              {workspace && (
                <Button disabled={!apps.length || apps.every((app) => working(status[app.id])) || pending.setup || apps.some((app) => pending['process-' + app.id])} onClick={() => void runAction('setup', startSetup)}>
                  <Play /> {pending.setup ? 'Starting…' : 'Run Setup'}
                </Button>
              )}
            </div>
          )}
        </div>

        {notice && <div className={notice.error ? 'notice notice-error' : 'notice'} role={notice.error ? 'alert' : 'status'}>{notice.text}</div>}
        {!loaded && <div className="notice" role="status">{notice?.error ? <Button variant="outline" size="sm" onClick={() => void runAction('reload', reload)} disabled={pending.reload}>Retry connection</Button> : 'Loading workspaces…'}</div>}

        {page === 'overview' && (
          <div className="metrics" aria-label="Workspace statistics">
            <div className="metric"><div>Applications <Server /></div><strong>{apps.length}</strong></div>
            <div className="metric metric-running"><div>Running <CirclePlay /></div><strong>{runningCount}</strong></div>
            <div className="metric metric-stopped"><div>Stopped <CirclePause /></div><strong>{stoppedCount}</strong></div>
          </div>
        )}

        {(page === 'overview' || page === 'applications') && (
          <section className="panel applications-panel" aria-labelledby="apps-heading">
            <div className="panel-heading apps-heading">
              <div>
                <h2 id="apps-heading">Applications</h2>
                {workspace && <p className="workspace-path mono" title={workspace.path}>{workspace.path}</p>}
              </div>
              {workspace && (
                <div className="panel-actions">
                  <Button variant="ghost" size="sm" title={git?.message || 'Check this workspace’s Git upstream'} onClick={() => void runAction('git', refreshGit)} disabled={pending.git}>
                    <GitBranch /> {pending.git ? 'Checking…' : gitSummary}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => startEdit()} disabled={pending.setup}><Plus /> Add app</Button>
                </div>
              )}
            </div>
            {candidates.length > 0 && workspace && (
              <div className="discovery">
                <FolderOpen size={17} />
                <span>{candidates.length} {candidates.length === 1 ? 'application' : 'applications'} found in this folder</span>
                <Button variant="outline" size="sm" onClick={() => startEdit()} disabled={pending.setup}>Review</Button>
              </div>
            )}
            {apps.length > 0 ? (
              <ul className="application-list">
                {apps.map((app) => {
                  const state = status[app.id]
                  const isWorking = working(state)
                  const isPending = pending.setup || pending['process-' + app.id]
                  const appGit = applicationUpdates[app.id]
                  const checkGit = 'git-' + app.id
                  return (
                    <li key={app.id} className="application-row">
                      <div className="application-icon"><Server size={17} /></div>
                      <button type="button" className="application-label" onClick={() => { setSelection(app.id); if (page === 'applications') setPage('logs') }} title={'Show logs for ' + app.name}>
                        <strong>{app.name}</strong>
                        <small className="mono">{app.command}</small>
                        {state?.message && <small className="row-error" title={state.message}>{state.message}</small>}
                        {appGit && <small>{gitLabel(appGit)}</small>}
                      </button>
                      <span className="port mono">{app.port ?? '—'}</span>
                      <Status state={state} />
                      <div className="application-actions">
                        <Button variant="ghost" size="icon" aria-label={(isWorking ? 'Stop ' : 'Start ') + app.name} title={isWorking ? 'Stop' : 'Start'} disabled={isPending} onClick={() => processAction(app)}>
                          {isWorking ? <Square /> : <Play />}
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={'Open ' + app.name} title="Open in browser" disabled={state?.status !== 'running' || !app.port} onClick={() => { if (app.port) void runAction('open-' + app.id, () => desktop.open(app.port as number)) }}>
                          <ArrowUpRight />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={'Check Git updates for ' + app.name} title={pending[checkGit] ? 'Checking Git updates…' : 'Check Git updates'} disabled={pending[checkGit]} onClick={() => void runAction(checkGit, () => refreshApplicationGit(app))}><GitBranch /></Button>
                        {workspace && <Button variant="ghost" size="icon" aria-label={'Edit .env for ' + app.name} title="Edit environment" onClick={() => setEnvironment({ workspacePath: workspace.path, projectPath: app.path })}><FileCog /></Button>}
                        <Button variant="ghost" size="icon" aria-label={'Edit ' + app.name} title="Edit" disabled={isWorking || isPending} onClick={() => startEdit(app)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" className="danger-icon" aria-label={'Remove ' + app.name} title="Remove" disabled={isWorking || isPending} onClick={() => setRemoval({ kind: 'application', application: app })}><Trash2 /></Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div className="empty-state">
                <div className="empty-icon"><Server size={22} /></div>
                <h3>{workspace ? 'No applications configured' : 'Choose a workspace folder'}</h3>
                <p>{workspace ? 'Review the apps Boetho found or enter a startup command manually.' : 'Select a project folder to discover its development applications.'}</p>
                {workspace ? <Button variant="outline" size="sm" onClick={() => startEdit()}><Plus /> Add application</Button> : workspaceButton}
              </div>
            )}
          </section>
        )}

        {(page === 'overview' || page === 'logs') && (
          <LogPanel desktop={desktop} applications={apps} selectedId={selectedApp?.id} onSelect={setSelection} running={selectedApp && status[selectedApp.id]} expanded={page === 'logs'} />
        )}

        {page === 'settings' && (
          <section className="panel settings-panel" aria-label="Settings">
            <div className="settings-row">
              <div><h2>Appearance</h2><p>Use the {theme === 'dark' ? 'light' : 'dark'} Boetho theme.</p></div>
              <Button variant="outline" onClick={onThemeChange}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'Light' : 'Dark'}</Button>
            </div>
            {workspace && <div className="settings-row">
              <div><h2>Current workspace</h2><p className="mono">{workspace.path}</p></div>
              <div className="panel-actions">
                <Button variant="outline" onClick={() => setEnvironment({ workspacePath: workspace.path, projectPath: workspace.path })}><FileCog /> Edit .env</Button>
                <Button variant="outline" disabled={isWatching || pending.setup} onClick={() => setRemoval({ kind: 'workspace', workspace })}><Trash2 /> Remove workspace</Button>
              </div>
            </div>}
            <div className="settings-row">
              <div><h2>Boetho backend</h2><p>Laravel API on port 8090</p></div>
              <Button variant="outline" onClick={onOpenBackend}><Server /> Manage backend</Button>
            </div>
            <div className="settings-row">
              <div><h2>{session.user.name}</h2><p>{session.user.email}</p></div>
              <Button variant="outline" disabled={!loaded || pending.signout || pending.setup || workspaces.some((item) => item.applications.some((app) => pending['process-' + app.id]))} onClick={() => void runAction('signout', signOut)}><LogOut />{pending.signout ? 'Signing out…' : 'Sign out'}</Button>
            </div>
          </section>
        )}
      </main>
      {editor && workspace && <ApplicationEditor editing={Boolean(editor.application)} workspace={workspace} initial={editor.fields} candidates={candidates} onSave={saveApplication} onClose={() => setEditor(undefined)} />}
      {environment && <EnvironmentEditor desktop={desktop} {...environment} onClose={() => setEnvironment(undefined)} />}
      {removal && <Modal title={'Remove ' + removal.kind + '?'} description={'Boetho will remove this ' + removal.kind + ' from your saved list. Your project files stay on disk.'} onClose={() => { if (!pending.remove) setRemoval(undefined) }}>
        {notice?.error && <p className="form-error" role="alert">{notice.text}</p>}
        <div className="modal-actions">
          <Button variant="outline" disabled={pending.remove} onClick={() => setRemoval(undefined)}>Cancel</Button>
          <Button variant="destructive" disabled={pending.remove} onClick={() => void runAction('remove', remove, 'Removed from Boetho.')}>{pending.remove ? 'Removing…' : 'Remove'}</Button>
        </div>
      </Modal>}
    </div>
  )
}
