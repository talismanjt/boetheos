import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BookOpen, FolderTree, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { WorkspaceArchitecture, WorkspaceCatalog } from './workspace-catalog'
import {
  CirclePause, CirclePlay, FileCog, Folder, FolderOpen, GitBranch, LayoutDashboard,
  LogOut, Moon, Play, Plus, Server, Settings, Square, SquareTerminal, Sun, Trash2,
} from 'lucide-react'
import type {
  Application, ApplicationFields, Desktop, GitStatus, ProcessStatus, Session, Workspace,
} from '../model'
import { errorText } from '../model'
import { ApplicationEditor } from './application-editor'
import { ApplicationTable } from './application-table'
import { Brand } from './brand'
import { EnvironmentEditor } from './environment-editor'
import { Modal } from './dialog'
import { LogPanel } from './log-panel'
import { sameDiscovery, savedLogLayout, working } from '../workspace-view'
import type { LogLayout } from '../workspace-view'
import { Button } from './ui/button'
import '../workspace-tools.css'

const Documents = lazy(() => import('./documents').then((module) => ({ default: module.Documents })))
const GitWorkflow = lazy(() => import('./git-workflow').then((module) => ({ default: module.GitWorkflow })))

const navigation = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'applications', label: 'Applications', icon: Server },
  { key: 'logs', label: 'Logs', icon: SquareTerminal },
  { key: 'architecture', label: 'Architecture', icon: FolderTree },
  { key: 'documents', label: 'Documents', icon: BookOpen },
  { key: 'git', label: 'Git Workflow', icon: GitBranch },
] as const

type Page = typeof navigation[number]['key'] | 'settings'
type Editor = { application?: Application; fields: ApplicationFields }
type Removal = { kind: 'workspace'; workspace: Workspace } | { kind: 'application'; application: Application }

const pageTitle: Record<Page, [string, string]> = {
  overview: ['Overview', 'Manage your local applications from one workspace.'],
  applications: ['Applications', 'Configure the development servers in this workspace.'],
  logs: ['Logs', 'Follow application output and diagnose startup issues.'],
  settings: ['Settings', 'Manage your appearance, workspaces, and account.'],
  architecture: ['Architecture', 'Browse the folder structure and configured services.'],
  documents: ['Documents', 'Read and edit product guides and workspace Markdown.'],
  git: ['Git Workflow', 'Inspect branches, commits, and working tree changes.'],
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
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('boetho.sidebar') === 'collapsed')
  const [profileOpen, setProfileOpen] = useState(false)
  const [unsavedDocument, setUnsavedDocument] = useState(false)
  const profile = useRef<HTMLDivElement>(null)
  const profileButton = useRef<HTMLButtonElement>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [activeId, setActiveId] = useState<number>(() => Number(localStorage.getItem('boetho.workspace.' + session.user.id)))
  const [selection, setSelection] = useState<number>()
  const [logLayout, setLogLayout] = useState(savedLogLayout)
  const [checkedIds, setCheckedIds] = useState<Set<number>>(() => new Set())
  const [setupCommand, setSetupCommand] = useState<'start' | 'stop'>('start')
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
  const candidates = (discoveries[workspace?.id] ?? []).filter((candidate) =>
    !apps.some((app) => sameDiscovery(app, candidate)),
  )
  const checkedApps = apps.filter((app) => checkedIds.has(app.id))
  const setupActive = apps.some((app) => working(status[app.id]))
  const setupBusy = pending.setup || pending.batch || apps.some((app) => pending['process-' + app.id])
  const isWatching = apps.some((item) => working(status[item.id]) || pending['process-' + item.id])
  const runningCount = apps.filter((item) => status[item.id]?.status === 'running').length
  const stoppedCount = apps.filter((item) => !status[item.id] || status[item.id]?.status === 'stopped').length
  const git = workspace && updates[workspace.id]

  function selectWorkspace(id: number) {
    setActiveId(id)
    setCheckedIds(new Set())
    localStorage.setItem('boetho.workspace.' + session.user.id, String(id))
  }

  function openPage(next: Page) {
    if (next !== page && unsavedDocument && !window.confirm('Discard unsaved Markdown changes?')) return
    setPage(next)
    setProfileOpen(false)
  }

  function toggleSidebar() {
    setCollapsed(!collapsed)
    localStorage.setItem('boetho.sidebar', collapsed ? 'expanded' : 'collapsed')
  }

  useEffect(() => {
    if (!profileOpen) return
    function onPointer(event: PointerEvent) {
      if (event.target instanceof Node && !profile.current?.contains(event.target)) setProfileOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProfileOpen(false)
        profileButton.current?.focus()
      }
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [profileOpen])

  function chooseLogLayout(layout: LogLayout) {
    setLogLayout(layout)
    localStorage.setItem('boetho.logLayout', String(layout))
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
    if (unsavedDocument && !window.confirm('Discard unsaved Markdown changes?')) return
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
    if (fields.port !== null) {
      const collision = workspaces.flatMap((item) => item.applications).find((app) => app.id !== application?.id && app.port === fields.port)
      if (collision) throw new Error(`Port ${fields.port} is already assigned to ${collision.name}. Choose a different port.`)
    }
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

  async function changeProcesses(scope: Application[], start: boolean) {
    if (!workspace) return
    const targets = scope.filter((app) => working(status[app.id]) !== start)
    const results = await Promise.allSettled(targets.map((app) => start ? desktop.start(app, workspace.path) : desktop.stop(app.id)))
    const latest = await desktop.getStatus()
    setStatus(latest)
    const failures = results.flatMap((item, index) => {
      const app = targets[index]
      if (item.status === 'rejected') return [`${app.name}: ${errorText(item.reason)}`]
      const state = latest[app.id]
      return start && (state?.status === 'conflict' || state?.status === 'failed')
        ? [`${app.name}: ${state.message ?? 'Startup failed.'}`]
        : []
    })
    if (failures.length) throw new Error(failures.join('\n'))
  }

  function toggleSetup() {
    const start = !setupActive
    setSetupCommand(start ? 'start' : 'stop')
    void runAction('setup', () => changeProcesses(apps, start))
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
    <Button variant={workspace ? 'outline' : 'default'} disabled={!loaded || pending.folder} onClick={() => void runAction('folder', pickWorkspace)}>
      <FolderOpen /> {pending.folder ? 'Opening…' : 'Select Folder'}
    </Button>
  )

  const gitSummary = git ? gitLabel(git) : 'Compare upstream'

  return (
    <div className={'app-shell' + (collapsed ? ' sidebar-collapsed' : '')}>
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={onThemeChange}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
          <div className="profile-control" ref={profile}>
            <button ref={profileButton} className="avatar" type="button" onClick={() => setProfileOpen(!profileOpen)} aria-label="Profile" aria-expanded={profileOpen} aria-controls="profile-panel" title={session.user.name}>
              {session.user.name.trim().slice(0, 1).toUpperCase() || 'B'}
            </button>
            {profileOpen && <div className="profile-dropdown" id="profile-panel">
              <div className="profile-identity"><strong>{session.user.name}</strong><span>{session.user.email}</span></div>
              <Button variant="ghost" onClick={() => openPage('settings')}><Settings /> Settings</Button>
              <Button variant="ghost" onClick={() => { setProfileOpen(false); onOpenBackend() }}><Server /> API diagnostics</Button>
              <Button variant="ghost" disabled={!loaded || pending.signout || pending.setup || pending.batch || workspaces.some((item) => item.applications.some((app) => pending['process-' + app.id]))} onClick={() => {
                if (unsavedDocument && !window.confirm('Discard unsaved Markdown changes?')) return
                setProfileOpen(false)
                void runAction('signout', signOut)
              }}><LogOut /> Sign out</Button>
            </div>}
          </div>
        </div>
      </header>
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="sidebar-workspace">
          <div className="sidebar-control">
            <span className="sidebar-label">Workspace</span>
            <Button variant="ghost" size="icon" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggleSidebar}>
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          </div>
          {workspace ? (
            <div className="workspace-picker">
              <Folder size={15} aria-hidden="true" />
              <select aria-label="Current workspace" title={workspace.name} value={workspace.id} onChange={(event) => {
                if (!unsavedDocument || window.confirm('Discard unsaved Markdown changes?')) selectWorkspace(Number(event.target.value))
              }}>
                {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
          ) : (
            <button className="workspace-empty" type="button" aria-label="Select a folder" title="Select a folder" disabled={!loaded || pending.folder} onClick={() => void runAction('folder', pickWorkspace)}>
              <FolderOpen size={15} /><span>Select a folder</span>
            </button>
          )}
        </div>
        <nav>
          {navigation.map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" className={page === key ? 'nav-link nav-active' : 'nav-link'} aria-current={page === key ? 'page' : undefined} aria-label={label} title={label} onClick={() => openPage(key)}>
              <Icon size={17} /><span>{label}</span>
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
                <Button variant={setupActive ? 'outline' : 'default'} disabled={!apps.length || setupBusy} onClick={toggleSetup}>
                  {setupActive ? <Square /> : <Play />}
                  {pending.setup ? (setupCommand === 'start' ? 'Starting setup…' : 'Stopping setup…') : setupActive ? 'Stop Setup' : 'Start Setup'}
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
                  <Button variant="ghost" size="sm" title={git?.message || 'Compare the last fetched upstream. Fetch in Git Workflow to refresh it.'} onClick={() => void runAction('git', refreshGit)} disabled={pending.git}>
                    <GitBranch /> {pending.git ? 'Checking…' : gitSummary}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => startEdit()} disabled={setupBusy}><Plus /> Add app</Button>
                </div>
              )}
            </div>
            {candidates.length > 0 && workspace && (
              <div className="discovery">
                <FolderOpen size={17} />
                <span>{candidates.length} {candidates.length === 1 ? 'application' : 'applications'} found in this folder</span>
                <Button variant="outline" size="sm" onClick={() => startEdit(undefined, candidates[0])} disabled={setupBusy}>Review</Button>
              </div>
            )}
            {apps.length > 0 && workspace ? (
              <ApplicationTable
                applications={apps}
                status={status}
                pending={pending}
                busy={setupBusy}
                checked={new Set(checkedApps.map((app) => app.id))}
                gitLabels={Object.fromEntries(Object.entries(applicationUpdates).map(([id, result]) => [id, gitLabel(result)]))}
                onCheck={(id, selected) => setCheckedIds((prior) => {
                  const next = new Set(prior)
                  if (selected) next.add(id)
                  else next.delete(id)
                  return next
                })}
                onCheckAll={(selected) => setCheckedIds(new Set(selected ? apps.map((app) => app.id) : []))}
                onBatch={(start) => void runAction('batch', () => changeProcesses(checkedApps, start))}
                onViewLogs={(app) => {
                  setSelection(app.id)
                  chooseLogLayout(1)
                  if (page === 'applications') setPage('logs')
                }}
                onRun={processAction}
                onOpen={(port) => void runAction('open-' + port, () => desktop.open(port))}
                onGit={(app) => void runAction('git-' + app.id, () => refreshApplicationGit(app))}
                onEnvironment={(app) => setEnvironment({ workspacePath: workspace.path, projectPath: app.path })}
                onEdit={startEdit}
                onRemove={(app) => setRemoval({ kind: 'application', application: app })}
              />
            ) : (
              <div className="empty-state">
                <div className="empty-icon"><Server size={22} /></div>
                <h3>{workspace ? 'No applications configured' : 'Choose a workspace folder'}</h3>
                <p>{workspace ? 'Review the apps Boetheos found or enter a startup command manually.' : 'Select a project folder to discover its development applications.'}</p>
                {workspace ? <Button variant="outline" size="sm" onClick={() => startEdit()}><Plus /> Add application</Button> : workspaceButton}
              </div>
            )}
          </section>
        )}

        {(page === 'overview' || page === 'logs') && (
          <LogPanel key={`logs-${workspace?.id ?? 'empty'}`} desktop={desktop} applications={apps} selectedId={selectedApp?.id} onSelect={setSelection} status={status} expanded={page === 'logs'} layout={logLayout} onLayout={chooseLogLayout} />
        )}

        {page === 'overview' && <WorkspaceCatalog key={'catalog-' + workspace?.id} desktop={desktop} workspace={workspace} compact onExplore={() => openPage('architecture')} />}
        {page === 'architecture' && <WorkspaceArchitecture desktop={desktop} workspace={workspace} />}
        {page === 'documents' && <Suspense fallback={<p role="status">Opening Documents…</p>}><Documents key={workspace?.id} desktop={desktop} workspace={workspace} onDirtyChange={setUnsavedDocument} /></Suspense>}
        {page === 'git' && <Suspense fallback={<p role="status">Opening Git Workflow…</p>}><GitWorkflow key={workspace?.id} desktop={desktop} workspace={workspace} /></Suspense>}
        {page === 'settings' && (
          <section className="panel settings-panel" aria-label="Settings">
            <div className="settings-row">
              <div><h2>Appearance</h2><p>Use the {theme === 'dark' ? 'light' : 'dark'} Boetheos theme.</p></div>
              <Button variant="outline" onClick={onThemeChange}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'Light' : 'Dark'}</Button>
            </div>
            {workspace && <div className="settings-row">
              <div><h2>Current workspace</h2><p className="mono">{workspace.path}</p></div>
              <div className="panel-actions">
                <Button variant="outline" onClick={() => setEnvironment({ workspacePath: workspace.path, projectPath: workspace.path })}><FileCog /> Edit .env</Button>
                <Button variant="outline" disabled={isWatching || pending.setup} onClick={() => setRemoval({ kind: 'workspace', workspace })}><Trash2 /> Remove workspace</Button>
              </div>
            </div>}
          </section>
        )}
      </main>
      {editor && workspace && <ApplicationEditor editing={Boolean(editor.application)} workspace={workspace} initial={editor.fields} candidates={candidates} onSave={saveApplication} onClose={() => setEditor(undefined)} />}
      {environment && <EnvironmentEditor desktop={desktop} {...environment} onClose={() => setEnvironment(undefined)} />}
      {removal && <Modal title={'Remove ' + removal.kind + '?'} description={'Boetheos will remove this ' + removal.kind + ' from your saved list. Your project files stay on disk.'} onClose={() => { if (!pending.remove) setRemoval(undefined) }}>
        {notice?.error && <p className="form-error" role="alert">{notice.text}</p>}
        <div className="modal-actions">
          <Button variant="outline" disabled={pending.remove} onClick={() => setRemoval(undefined)}>Cancel</Button>
          <Button variant="destructive" disabled={pending.remove} onClick={() => void runAction('remove', remove, 'Removed from Boetheos.')}>{pending.remove ? 'Removing…' : 'Remove'}</Button>
        </div>
      </Modal>}
    </div>
  )
}
