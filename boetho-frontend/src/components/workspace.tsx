import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { WorkspaceArchitecture, WorkspaceCatalog } from './workspace-catalog'
import { Database, House, Search, SlidersHorizontal } from 'lucide-react'
import type { ShellRequest, TableRef } from '../workbench-model'
import { CommandPalette, HomeShortcuts } from './command-palette'
import type { Favorite } from './tools/favorites'
import { loadFavorites } from './tools/favorites'
import {
  Archive, ArrowLeft, FileText, Folder, FolderOpen, FolderPlus, FolderTree,
  GitBranch, LayoutDashboard, ListTree, Moon, Play, Plus, Server, Settings, Square, SquareTerminal, Sun,
} from 'lucide-react'
import type {
  Application, ApplicationFields, Desktop, Discovery, GitStatus, ProcessStatus, Workspace,
} from '../model'
import { errorText } from '../model'
import { ApplicationEditor } from './application-editor'
import { ApplicationTable } from './application-table'
import { AppSettings } from './app-settings'
import type { Navigation } from './app-settings'
import { Brand } from './brand'
import { EnvironmentEditor } from './environment-editor'
import { Modal } from './dialog'
import { Playbook } from './playbook'
import { ModuleHome } from './module-home'
import { moduleCards } from './module-registry'
import type { ModuleId } from './module-registry'
import { LogPanel } from './log-panel'
import { sameDiscovery, savedLogLayout, savedWorkspaceId, startServices, working, workspaceSelectionKey } from '../workspace-view'
import type { LogLayout } from '../workspace-view'
import { Button } from './ui/button'
import { WorkspaceScanDialog } from './workspace-scan-dialog'
import { WorkspaceSetup } from './workspace-setup'
import type { SetupSelection } from './workspace-setup'
import type { WorkspaceScan } from './workspace-scan-dialog'
import { WorkspaceSettings } from './workspace-settings'
import { WorkspaceOverview } from './workspace-overview'
import '../workspace-tools.css'
import './workspace-shell.css'
import './workbench.css'
import './module-surfaces.css'

const TerminalDock = lazy(() => import('./terminal-dock').then(module => ({ default: module.TerminalDock })))
const DatabaseBrowser = lazy(() => import('./databases').then(module => ({ default: module.DatabaseBrowser })))

const Documents = lazy(() => import('./documents').then((module) => ({ default: module.Documents })))
const GitWorkflow = lazy(() => import('./git-workflow').then((module) => ({ default: module.GitWorkflow })))

type Page = ModuleId | 'home' | 'settings'
const navigationKey = 'boetho.navigation'
const destinations = [
  { id: 'home', label: 'Home', icon: House },
  ...moduleCards,
  { id: 'settings', label: 'App settings', icon: Settings },
] as const
type Editor = { application?: Application; fields: ApplicationFields; reviewFrom?: HTMLElement | null }

const moduleSections = {
  overview: [
    { id: 'workspace-summary', label: 'Summary', icon: LayoutDashboard },
    { id: 'apps-heading', label: 'Services', icon: Server },
    { id: 'logs-heading', label: 'Live logs', icon: SquareTerminal },
    { id: 'folder-preview', label: 'Folder preview', icon: FolderTree },
  ] as const,
  applications: [{ id: 'apps-heading', label: 'Service list', icon: Server }],
  logs: [{ id: 'logs-heading', label: 'Live output', icon: SquareTerminal }],
  databases: [],
  architecture: [
    { id: 'workspace-services', label: 'Service map', icon: Server, needsWorkspace: true },
    { id: 'folder-structure', label: 'Folder structure', icon: FolderTree },
  ],
  documents: [
    { id: 'markdown-library', label: 'File library', icon: ListTree },
    { id: 'markdown-document', label: 'Editor and preview', icon: FileText },
  ],
  git: [
    { id: 'git-module-content', label: 'Repository', icon: GitBranch },
    { id: 'git-history-title', label: 'Commit graph', icon: ListTree, needsWorkspace: true },
    { id: 'git-changes-title', label: 'Working tree', icon: FileText, needsWorkspace: true },
    { id: 'git-tools-title', label: 'Repository actions', icon: Settings, needsWorkspace: true },
    { id: 'git-stashes-title', label: 'Stashes', icon: Archive, needsWorkspace: true },
  ],
}

type OverviewSection = typeof moduleSections.overview[number]['id']

function gitLabel(result: GitStatus) {
  if (result.status === 'unavailable') return 'Git check unavailable'
  if (result.ahead && result.behind) return `${result.ahead} ahead, ${result.behind} behind`
  if (result.behind) return `${result.behind} behind`
  if (result.ahead) return `${result.ahead} ahead`
  return 'Up to date'
}

export function WorkspaceScreen({
  desktop,
  theme,
  onThemeChange,
  onOpenBackend,
}: {
  desktop: Desktop
  theme: 'dark' | 'light'
  onThemeChange: () => void
  onOpenBackend: () => void
}) {
  const [page, setPage] = useState<Page>('home')
  const [navigation, setNavigation] = useState<Navigation>(() =>
    localStorage.getItem(navigationKey) === 'island' ? 'island' : 'sidebar')
  const [section, setSection] = useState<string>()
  const [overviewSection, setOverviewSection] = useState<OverviewSection>('workspace-summary')
  const overviewFocus = useRef(false)
  const settingsReturn = useRef<Exclude<Page, 'settings'>>('home')
  const focusAfterNavigation = useRef(false)
  const moduleHeading = useRef<HTMLHeadingElement>(null)
  const [gitProjectPath, setGitProjectPath] = useState<string>()
  const [unsavedDocument, setUnsavedDocument] = useState(false)
  const [pendingDiscard, setPendingDiscard] = useState<{ destination: string; action: () => void }>()
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [activeId, setActiveId] = useState<number>()
  const [selection, setSelection] = useState<number>()
  const [logLayout, setLogLayout] = useState(savedLogLayout)
  const [checkedIds, setCheckedIds] = useState<Set<number>>(() => new Set())
  const [setupCommand, setSetupCommand] = useState<'start' | 'stop'>('start')
  const [status, setStatus] = useState<Record<string, ProcessStatus>>({})
  const [discoveries, setDiscoveries] = useState<Record<number, Discovery['applications']>>({})
  const [scan, setScan] = useState<WorkspaceScan>()
  const [setup, setSetup] = useState<SetupSelection>()
  const scanLauncher = useRef<HTMLElement | null>(null)
  const [updates, setUpdates] = useState<Record<number, GitStatus>>({})
  const [applicationUpdates, setApplicationUpdates] = useState<Record<number, GitStatus>>({})
  const [editor, setEditor] = useState<Editor>()
  const [environment, setEnvironment] = useState<{ workspacePath: string; projectPath: string }>()
  const [removal, setRemoval] = useState<Application>()
  const [settingsWorkspaceId, setSettingsWorkspaceId] = useState<number>()
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [loaded, setLoaded] = useState(false)
  const [palette, setPalette] = useState<{ serviceId?: number; favorite?: Favorite }>()
  const [dockOpen, setDockOpen] = useState(false)
  const [shellLaunch, setShellLaunch] = useState<{ root: string; request: ShellRequest; nonce: number }>()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [dbLaunch, setDbLaunch] = useState<{ root: string; serviceId?: number; table?: TableRef; nonce: number }>()
  const [tables, setTables] = useState<TableRef[]>([])
  const [databaseRoot, setDatabaseRoot] = useState<string>()
  const nonce = useRef(0)
  const toggleButton = useRef<HTMLButtonElement>(null)
  const content = useRef<HTMLElement>(null)

  const workspace = workspaces.find((entry) => entry.id === activeId) ?? workspaces[0]
  const settingsWorkspace = workspaces.find((entry) => entry.id === settingsWorkspaceId)
  const currentModule = moduleCards.find((item) => item.id === page)
  const apps = workspace?.applications ?? []
  const selectedApp = apps.find((item) => item.id === selection) ?? apps.find((item) => working(status[item.id])) ?? apps[0]
  const candidates = (discoveries[workspace?.id] ?? []).filter((candidate) =>
    !apps.some((app) => sameDiscovery(app, candidate)) &&
    !(candidate.savedNext && workspaces.some(w => w.applications.some(app => app.id === candidate.savedNext?.id))),
  )
  const checkedApps = apps.filter((app) => checkedIds.has(app.id))
  const setupActive = apps.some((app) => working(status[app.id]))
  const setupBusy = pending.setup || pending.batch || apps.some((app) => pending['process-' + app.id] || pending['stop-' + app.id])
  const git = workspace && updates[workspace.id]
  const root = workspace?.path
  const shellCount = root ? counts[root] ?? 0 : 0
  const favorites = root ? loadFavorites(root) : []

  useEffect(() => {
    if (!Object.values(counts).some(Boolean)) return
    const protect = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [counts])

  useLayoutEffect(() => {
    void desktop.selectWorkbench(root).catch((error: unknown) => setNotice({ text: errorText(error), error: true }))
  }, [desktop, root])

  function launchShell(request: ShellRequest) {
    if (!root) return
    setShellLaunch({ root, request, nonce: ++nonce.current })
    setDockOpen(true)
  }

  function hideDock() {
    setDockOpen(false)
    toggleButton.current?.focus()
  }

  function toggleDock() {
    if (dockOpen) hideDock()
    else setDockOpen(true)
  }

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (!root || event.defaultPrevented || event.isComposing || document.querySelector('[role="dialog"]')) return
      if (event.ctrlKey && event.code === 'Backquote') {
        event.preventDefault()
        if (dockOpen) hideDock()
        else setDockOpen(true)
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' &&
        !(event.target instanceof Element && event.target.closest('.xterm'))) {
        event.preventDefault()
        setPalette({ serviceId: selection })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [root, dockOpen, selection])

  function browse(serviceId?: number, table?: TableRef) {
    if (!root) return
    openPage('databases', () => {
      if (serviceId !== undefined || table) setDbLaunch({ root, serviceId, table, nonce: ++nonce.current })
    })
  }

  function selectWorkspace(id?: number) {
    setSetup(undefined)
    setTables([])
    setDbLaunch(undefined)
    setPalette(undefined)
    setDockOpen(false)
    setActiveId(id)
    setSelection(undefined)
    setGitProjectPath(undefined)
    setCheckedIds(new Set())
    setSection(undefined)
    if (id) localStorage.setItem(workspaceSelectionKey, String(id))
    else localStorage.removeItem(workspaceSelectionKey)
  }

  function requestNavigation(destination: string, action: () => void) {
    if (unsavedDocument) setPendingDiscard({ destination, action })
    else action()
  }

  function openPage(next: Page, onNavigate?: () => void) {
    if (next === page) {
      onNavigate?.()
      moduleHeading.current?.focus()
      return
    }
    requestNavigation(next === 'settings' ? 'open App settings' : `open ${moduleCards.find((item) => item.id === next)?.label ?? 'Home'}`, () => {
      if (next === 'databases') setDatabaseRoot(root)
      onNavigate?.()
      if (next === 'settings' && page !== 'settings') settingsReturn.current = page
      focusAfterNavigation.current = true
      setSection(undefined)
      setPage(next)
    })
  }

  function openServiceGit(application: Application) {
    setGitProjectPath(application.path)
    openPage('git')
  }

  useLayoutEffect(() => {
    if (!focusAfterNavigation.current) return
    focusAfterNavigation.current = false
    window.scrollTo(0, 0)
    content.current?.scrollTo(0, 0)
    if (page !== 'home') moduleHeading.current?.focus({ preventScroll: true })
    else document.getElementById('module-home-heading')?.focus({ preventScroll: true })
  }, [page])

  function openOverviewSection(next: OverviewSection) {
    if (overviewSection === next) return
    overviewFocus.current = true
    setOverviewSection(next)
  }

  useLayoutEffect(() => {
    if (!overviewFocus.current) return
    overviewFocus.current = false
    const title = document.getElementById(overviewSection)
    if (title) {
      title.tabIndex = -1
      title.focus()
    }
  }, [overviewSection])

  function jumpToSection(id: string) {
    const target = document.getElementById(id)
    if (!target) {
      moduleHeading.current?.focus()
      return
    }
    setSection(id)
    target.tabIndex = -1
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'start' })
  }

  function chooseLogLayout(layout: LogLayout) {
    setLogLayout(layout)
    localStorage.setItem('boetho.logLayout', String(layout))
  }

  function viewServiceLogs(id: number) {
    const target = workspaces.find(w => w.applications.some(app => app.id === id))
    if (!target) {
      setNotice({ text: 'This service is no longer available.', error: true })
      return
    }
    const selectSource = () => {
      if (target.id !== workspace?.id) selectWorkspace(target.id)
      setSelection(id)
      chooseLogLayout(1)
    }
    if (page === 'overview' && target.id === workspace?.id) {
      selectSource()
      openOverviewSection('logs-heading')
    } else openPage('logs', selectSource)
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

  const applyLoadedWorkspaces = useCallback((items: Workspace[]) => {
    const initialId = savedWorkspaceId(items)
    if (initialId !== undefined) localStorage.setItem(workspaceSelectionKey, String(initialId))
    setActiveId(initialId)
    setWorkspaces(items)
    setLoaded(true)
  }, [])

  async function reload() {
    await desktop.restartBackend?.()
    const result = await desktop.request<{ workspaces: Workspace[] }>('/api/workspaces')
    applyLoadedWorkspaces(result.workspaces)
  }

  useEffect(() => {
    let active = true
    void desktop.request<{ workspaces: Workspace[] }>('/api/workspaces')
      .then((result) => { if (active) applyLoadedWorkspaces(result.workspaces) })
      .catch((error: unknown) => { if (active) setNotice({ text: errorText(error), error: true }) })
    return () => { active = false }
  }, [desktop, applyLoadedWorkspaces])

  useEffect(() => {
    let active = true
    let reading = false
    async function refresh() {
      if (reading) return
      reading = true
      try {
        const result = await desktop.getStatus()
        if (active) setStatus((current) => {
          const entries = Object.entries(result)
          return entries.length === Object.keys(current).length && entries.every(([id, next]) =>
            current[id]?.status === next.status && current[id].message === next.message && current[id].live === next.live &&
            current[id].waitingForPage === next.waitingForPage &&
            current[id].reason === next.reason && current[id].ownerId === next.ownerId && current[id].port === next.port) ? current : result
        })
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

  function pickWorkspace() {
    requestNavigation('add a workspace', () => { void runAction('folder', chooseWorkspaceFolder) })
  }

  async function chooseWorkspaceFolder() {
    const folder = await desktop.selectWorkspace()
    if (folder) void scanFolder(folder)
  }

  async function scanFolder(path: string) {
    if (!scan && document.activeElement instanceof HTMLElement) scanLauncher.current = document.activeElement
    const attempt = { path, status: 'scanning' } as const
    setScan(attempt)
    try {
      const result = await desktop.scanWorkspace(path)
      setScan((current) => current === attempt ? { path: result.path, status: 'ready', result } : current)
    } catch (failure) {
      setScan((current) => current === attempt ? { path, status: 'failed', error: errorText(failure) } : current)
    }
  }

  async function saveWorkspace(result: Discovery, applications: ApplicationFields[]) {
    let saved: Workspace
    try {
      const response = await desktop.request<{ workspace: Workspace }>('/api/workspaces', {
        method: 'POST',
        body: { name: result.name, path: result.path, applications },
      })
      saved = response.workspace
    } catch (failure) {
      if (!/did not respond|did not return JSON/.test(errorText(failure))) throw failure
      const catalog = await desktop.request<{ workspaces: Workspace[] }>('/api/workspaces')
      const existing = catalog.workspaces.find(item => item.path === result.path)
      if (!existing || !applications.every(fields => existing.applications.some(app =>
        app.path === fields.path && app.command === fields.command && app.port === fields.port))) {
        setWorkspaces(catalog.workspaces)
        throw new Error('Could not confirm all saved services. Review the refreshed list before retrying.', { cause: failure })
      }
      saved = existing
    }
    setWorkspaces((current) => current.some((item) => item.id === saved.id)
      ? current.map((item) => item.id === saved.id ? saved : item)
      : [...current, saved])
    selectWorkspace(saved.id)
    setDiscoveries((current) => ({ ...current, [saved.id]: result.applications }))
    setScan(undefined)
    const confirmed = saved.applications.filter(app => applications.some(fields =>
      app.path === fields.path && app.port === fields.port && app.command === fields.command))
    setSetup({
      applications: applications.length ? confirmed : saved.applications,
      warning: confirmed.length < applications.length
        ? 'Some choices already exist with different settings. Review them separately in Services.' : undefined,
    })
    setNotice({ text: applications.length ? 'Workspace and selected services saved.' : 'Workspace opened.' })
  }

  async function saveApplication(fields: ApplicationFields) {
    if (!workspace || !editor) return
    const application = editor.application
    if (fields.port !== null) {
      const collision = workspaces.flatMap((item) => item.applications).find((app) => app.id !== application?.id && app.port === fields.port)
      if (collision) throw new Error(`Port ${fields.port} is already assigned to ${collision.name}. Review that service before choosing another port.`)
    }
    const path = application ? '/api/applications/' + application.id : '/api/workspaces/' + workspace.id + '/applications'
    const projectPath = await desktop.validateProject(workspace.path, fields.path)
    const result = await desktop.request<{ application: Application }>(path, {
      method: application ? 'PATCH' : 'POST',
      body: { ...fields, path: projectPath },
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
    await desktop.request('/api/applications/' + removal.id, { method: 'DELETE' })
    setWorkspaces((current) => current.map((entry) => ({ ...entry, applications: entry.applications.filter((app) => app.id !== removal.id) })))
    setRemoval(undefined)
  }

  async function renameWorkspace(target: Workspace, name: string) {
    const { workspace: saved } = await desktop.request<{ workspace: Workspace }>('/api/workspaces/' + target.id, {
      method: 'PATCH', body: { name },
    })
    setWorkspaces((current) => current.map((entry) => entry.id === saved.id ? { ...entry, name: saved.name } : entry))
  }

  async function deleteWorkspace(target: Workspace) {
    if (unsavedDocument && !window.confirm('Discard unsaved Markdown changes?')) return false
    await desktop.request('/api/workspaces/' + target.id, { method: 'DELETE' })
    const remaining = workspaces.filter((entry) => entry.id !== target.id)
    setWorkspaces(remaining)
    setSettingsWorkspaceId(undefined)
    if (workspace?.id === target.id) selectWorkspace(remaining[0]?.id)
    if (!remaining.length && page !== 'home') {
      focusAfterNavigation.current = true
      setPage('home')
    }
    setNotice({ text: `${target.name} was deleted. Its services have stopped.` })
    return true
  }

  async function changeProcesses(scope: Application[], start: boolean) {
    if (!workspace) return
    const targets = scope.filter((app) => working(status[app.id]) !== start)
    const results = await (start
      ? startServices(targets, workspace.path, desktop)
      : Promise.allSettled(targets.map(app => desktop.stop(app.id))))
    const latest = await desktop.getStatus()
    setStatus(latest)
    const failures = results.flatMap((item, index) => {
      const app = targets[index]
      if (item.status === 'rejected') return [`${app.name}: ${errorText(item.reason)}`]
      const state = latest[app.id]
      // Home shows the live issue and its recovery action beside the service.
      return start && page !== 'home' && (state?.status === 'conflict' || state?.status === 'failed')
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

  // A start can still be awaiting migrations. Keep cancellation independent
  // so it neither waits for that request nor clears its pending flag.
  function stopMigration(id: number) {
    if (pending['stop-' + id]) return
    void runAction('stop-' + id, async () => {
      try {
        await desktop.stop(id)
      } finally {
        setStatus(await desktop.getStatus())
      }
    })
  }

  function processAction(app: Application) {
    if (!workspace) return
    if (status[app.id]?.reason === 'migrating') return stopMigration(app.id)
    const start = !working(status[app.id])
    void runAction('process-' + app.id, async () => {
      try {
        if (start) await desktop.start(app, workspace.path)
        else await desktop.stop(app.id)
      } finally {
        setStatus(await desktop.getStatus())
      }
    })
  }

  const gitSummary = git ? gitLabel(git) : 'Compare upstream'

  return (
    <div className="workbench" data-navigation={navigation}>
    <div className={`app-shell module-shell ${page === 'databases' ? 'database-shell' : ''}`} data-page={page}>
      <button className="module-skip" type="button" onClick={() => document.getElementById('main-content')?.focus()}>Skip to content</button>
      <div className="shell-brand"><Brand /></div>
      <header className="topbar">
        <div className="project-controls" role="group" aria-label="Workspace controls">
          <div className="workspace-picker" title={workspace?.path}>
            <Folder size={16} aria-hidden="true" />
            <select aria-label="Current workspace" value={workspace?.id ?? ''} disabled={!workspace} onChange={(event) => {
              const next = workspaces.find((item) => item.id === Number(event.target.value))
              if (next && next.id !== workspace?.id) requestNavigation(`switch to ${next.name}`, () => selectWorkspace(next.id))
            }}>
              {!workspace && <option value="">{loaded ? 'No workspace' : 'Loading…'}</option>}
              {workspaces.map((item) => <option key={item.id} value={item.id}>
                {workspaces.some((other) => other.id !== item.id && other.name === item.name) ? `${item.name} · ${item.path}` : item.name}{counts[item.path] ? ` · ${counts[item.path]} active` : ''}
              </option>)}
            </select>
          </div>
          <Button variant="ghost" size="icon" aria-label="Workspace settings" title="Workspace settings"
            disabled={!workspace} onClick={() => setSettingsWorkspaceId(workspace?.id)}><SlidersHorizontal /></Button>
          <Button variant={workspace ? 'ghost' : 'default'} size="icon" title="Add workspace" aria-label="Add workspace"
            disabled={!loaded || pending.folder} onClick={pickWorkspace}><FolderPlus /></Button>
        </div>
        <div className="topbar-actions">
          {workspace && <>
            <Button size="sm" variant="outline" className="workbench-shortcut" aria-label={`Find action ${desktop.ptyPlatform === 'darwin' ? '⌘ K' : 'Ctrl K'}`} title="Find action (⌘/Ctrl K)" onClick={() => setPalette({ serviceId: selection })}>
              <Search /><span>Find action</span><kbd>{desktop.ptyPlatform === 'darwin' ? '⌘ K' : 'Ctrl K'}</kbd>
            </Button>
            <Button size="sm" ref={toggleButton} variant={dockOpen ? 'default' : 'outline'} className="workbench-shortcut" aria-label={`Terminal · ${shellCount} running`} aria-expanded={dockOpen} title="Terminal (Ctrl + `)" onClick={toggleDock}>
              <SquareTerminal /><span>Terminal{shellCount > 0 ? ` · ${shellCount}` : ''}</span>
            </Button>
          </>}
          <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={onThemeChange}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
          <Playbook />
          <Button variant="ghost" size="icon" aria-label="API diagnostics" title="API diagnostics" onClick={onOpenBackend}><Server /></Button>
        </div>
      </header>
      <nav className="module-nav" aria-label="Modules">
        {destinations.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" data-module={id} title={label} aria-label={label}
            aria-current={page === id ? 'page' : undefined} onClick={() => openPage(id)}>
            <Icon size={17} aria-hidden="true" /><span>{label}</span>
          </button>
        ))}
      </nav>
      <main ref={content} className="workspace-content" id="main-content" tabIndex={-1}>
        {page === 'settings' && <Button className="settings-back" variant="ghost" size="sm" onClick={() => openPage(settingsReturn.current)}><ArrowLeft /> Back</Button>}
        {page === 'databases' && <div className="database-heading">
          <Database aria-hidden="true" size={18} /><h1 ref={moduleHeading} tabIndex={-1}>Databases</h1>
          {!workspace && <p>Select a workspace to connect.</p>}
        </div>}
        {currentModule && page !== 'databases' && <div className="page-heading">
          <div><h1 ref={moduleHeading} tabIndex={-1}>{currentModule.label}</h1><p>{currentModule.description}</p></div>
          {workspace && (page === 'overview' || page === 'applications') && (
            <Button variant={setupActive ? 'outline' : 'default'} disabled={!apps.length || setupBusy} onClick={toggleSetup}>
              {setupActive ? <Square /> : <Play />}
              {pending.setup ? (setupCommand === 'start' ? 'Starting setup…' : 'Stopping setup…') : setupActive ? 'Stop Setup' : 'Start Setup'}
            </Button>
          )}
        </div>}
        {currentModule && page !== 'home' && page !== 'settings' && moduleSections[page].length > 1 &&
        <nav className="section-nav" aria-label={`${currentModule.label} sections`}>
          {page === 'overview' ? moduleSections.overview.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={'nav-link' + (overviewSection === id ? ' nav-active' : '')}
              aria-current={overviewSection === id ? 'page' : undefined} onClick={() => openOverviewSection(id)}>
              <Icon size={17} /><span>{label}</span>
            </button>
          )) : moduleSections[page].filter((item) => workspace || !('needsWorkspace' in item)).map(({ id, label, icon: Icon }, index) => {
            const active = section ? section === id : index === 0
            return (
              <button key={id} type="button" className={'nav-link' + (active ? ' nav-active' : '')}
                aria-current={active ? 'location' : undefined} onClick={() => jumpToSection(id)}>
                <Icon size={17} /><span>{label}</span>
              </button>
            )
          })}
        </nav>}
        {page === 'logs' && apps.length > 0 && <nav className="module-service-list" aria-label="Log sources">
          <span className="sidebar-label" aria-hidden="true">Services</span>
          {apps.map((app) => {
            const active = logLayout === 1 && selectedApp?.id === app.id
            return <button key={app.id} type="button" className={'nav-link' + (active ? ' nav-active' : '')}
              aria-current={active ? 'true' : undefined} onClick={() => {
                setSelection(app.id)
                chooseLogLayout(1)
                jumpToSection('logs-heading')
              }}><Server size={16} /><span>{app.name}</span></button>
          })}
        </nav>}

        {notice && <div className={notice.error ? 'notice notice-error' : 'notice'} role={notice.error ? 'alert' : 'status'}>{notice.text}</div>}
        <div role="status" aria-atomic="false" className="sr-only">
          {apps.map(app => {
            const state = status[app.id]
            const message = state?.message ?? (state?.status === 'running' ? 'Running.' : undefined)
            return message && <span key={app.id}>{`${app.name}: ${message} `}</span>
          })}
        </div>
        {!loaded && <div className="notice" role="status">{notice?.error ? <Button variant="outline" size="sm" onClick={() => void runAction('reload', reload)} disabled={pending.reload}>Retry connection</Button> : 'Loading workspaces…'}</div>}

        {page === 'home' && <ModuleHome
          workspace={workspace}
          loaded={loaded}
          status={status}
          setupActive={setupActive}
          setupBusy={setupBusy}
          pending={pending}
          onLogs={viewServiceLogs}
          onRun={processAction}
          onAddWorkspace={pickWorkspace}
          onToggleSetup={toggleSetup}
          onManageServices={() => openPage('applications')}
          shortcuts={workspace && <HomeShortcuts favorites={favorites} workspace={workspace}
            onChoose={favorite => setPalette({ serviceId: favorite?.serviceId, favorite })}
            onShell={() => launchShell({})} onDatabase={() => browse()} />}
        />}

        {workspace && (page === 'databases' || databaseRoot === root || tables.length > 0) && (
          <div hidden={page !== 'databases'} key={workspace.id}>
            <Suspense fallback={<p role="status">Opening Databases…</p>}>
              <DatabaseBrowser workspace={workspace} desktop={desktop} onTables={setTables}
                launch={dbLaunch?.root === root ? dbLaunch : undefined} />
            </Suspense>
          </div>
        )}

        {page === 'settings' && <AppSettings desktop={desktop} headingRef={moduleHeading} theme={theme} onThemeChange={onThemeChange}
          navigation={navigation} onNavigation={value => {
            setNavigation(value)
            localStorage.setItem(navigationKey, value)
          }} />}

        {page === 'overview' && overviewSection === 'workspace-summary' && <WorkspaceOverview
          applications={apps} workspace={workspace} status={status} loaded={loaded} onShowServices={() => openOverviewSection('apps-heading')} />}

        {((page === 'overview' && overviewSection === 'apps-heading') || page === 'applications') && (
          <section className="panel applications-panel" aria-labelledby="apps-heading">
            <div className="panel-heading apps-heading">
              <div>
                <h2 id="apps-heading">Services</h2>
                {workspace && <p className="workspace-path mono" title={workspace.path}>{workspace.path}</p>}
              </div>
              {workspace && (
                <div className="panel-actions">
                  <Button variant="ghost" size="sm" title={git?.message || 'Compare the last fetched upstream. Fetch in Git Workflow to refresh it.'} onClick={() => void runAction('git', refreshGit)} disabled={pending.git}>
                    <GitBranch /> {pending.git ? 'Checking…' : gitSummary}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { void scanFolder(workspace.path) }} disabled={setupBusy || pending.folder}>
                    <FolderOpen /> Scan folder
                  </Button>
                  <Button variant="outline" size="sm" disabled={setupBusy} onClick={() => setSetup({ applications: apps })}>Resume setup</Button>
                  <Button variant="outline" size="sm" onClick={() => startEdit()} disabled={setupBusy}><Plus /> Add service</Button>
                </div>
              )}
            </div>
            {candidates.length > 0 && workspace && (
              <div className="discovery">
                <FolderOpen size={17} />
                <span>{candidates.length} more {candidates.length === 1 ? 'service' : 'services'} found in this folder</span>
                <Button variant="outline" size="sm" onClick={() => startEdit(undefined, candidates[0])} disabled={setupBusy}>Review</Button>
              </div>
            )}
            {apps.length > 0 && workspace ? (
              <ApplicationTable
                key={workspace.id}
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
                onCheckPage={(ids, selected) => setCheckedIds((prior) => {
                  const next = new Set(prior)
                  for (const id of ids) {
                    if (selected) next.add(id)
                    else next.delete(id)
                  }
                  return next
                })}
                onClear={() => setCheckedIds(new Set())}
                onBatch={(start) => void runAction('batch', () => changeProcesses(checkedApps, start))}
                onViewLogs={viewServiceLogs}
                onFreePort={(id, port) => void runAction('free-' + id, async () => {
                  if (await desktop.freePort(id, port)) {
                    setStatus(await desktop.getStatus())
                    setNotice({ text: `Port ${port} is free. Start the service when ready.` })
                    document.getElementById(`service-run-${id}`)?.focus()
                  }
                })}
                onRun={processAction}
                onOpen={(port) => void runAction('open-' + port, () => desktop.open(port))}
                onLive={app => setSetup({ applications: apps, liveOnly: app.id })}
                onRetryLive={id => void runAction('live-' + id, () => desktop.retryLive(workspace.path, id))}
                onTerminal={app => { setSelection(app.id); launchShell({ serviceId: app.id }) }}
                onExternal={(app) => void runAction('terminal-' + app.id, () => desktop.openTerminal(workspace.path, app.id))}
                onDatabase={app => browse(app.id)}
                onGit={(app) => void runAction('git-' + app.id, () => refreshApplicationGit(app))}
                onSwitchBranch={openServiceGit}
                onEnvironment={(app) => setEnvironment({ workspacePath: workspace.path, projectPath: app.path })}
                onEdit={startEdit}
                onRemove={setRemoval}
              />
            ) : (
              <div className="empty-state">
                <div className="empty-icon"><Server size={22} /></div>
                <h3>{workspace ? 'No services configured' : 'Choose a workspace folder'}</h3>
                <p>{workspace ? 'Scan the folder to find services or enter a startup command manually.' : 'Select a project folder to discover its development services.'}</p>
              </div>
            )}
          </section>
        )}

        {((page === 'overview' && overviewSection === 'logs-heading') || page === 'logs') && (
          <LogPanel key={`logs-${workspace?.id ?? 'empty'}`} desktop={desktop} root={root} applications={apps} selectedId={selectedApp?.id} onSelect={setSelection} status={status} expanded layout={logLayout} onLayout={chooseLogLayout} />
        )}

        {page === 'overview' && overviewSection === 'folder-preview' && <WorkspaceCatalog key={'catalog-' + workspace?.id} desktop={desktop} workspace={workspace} compact onExplore={() => openPage('architecture')} />}
        {page === 'architecture' && <WorkspaceArchitecture desktop={desktop} workspace={workspace} />}
        {page === 'documents' && <Suspense fallback={<p role="status">Opening Documents…</p>}><Documents key={workspace?.id} desktop={desktop} workspace={workspace} onDirtyChange={setUnsavedDocument} /></Suspense>}
        {page === 'git' && <div id="git-module-content"><Suspense fallback={<p role="status">Opening Git Workflow…</p>}><GitWorkflow key={JSON.stringify([workspace?.id, gitProjectPath])} desktop={desktop} workspace={workspace} initialProject={gitProjectPath}
          status={status} pending={pending} onStopMigration={stopMigration} onLogs={viewServiceLogs} onRetry={id => {
            const target = workspaces.find(w => w.applications.some(app => app.id === id))
            const app = target?.applications.find(app => app.id === id)
            if (!target || !app) return
            void runAction('process-' + id, async () => {
              try {
                if (status[id]?.status === 'running') await desktop.retryLive(target.path, id)
                else await desktop.start(app, target.path)
              } finally {
                setStatus(await desktop.getStatus())
              }
            })
          }}
          onCheckout={() => {
            setUpdates({})
            setApplicationUpdates({})
            setDiscoveries({})
            setScan(undefined)
            setSetup(undefined)
          }} /></Suspense></div>}
      </main>
      {setup && workspace && <WorkspaceSetup selection={setup} desktop={desktop} workspace={workspace} status={status}
        onClose={() => setSetup(undefined)} onLogs={viewServiceLogs} />}
      {scan && <WorkspaceScanDialog scan={scan} reviewPorts={desktop.reviewPorts} existing={workspaces.find((item) => item.path === scan.path)}
        onReview={(app) => {
          const target = workspaces.find(w => w.applications.some(a => a.id === app.id))
          if (!target) return
          if (target.id !== workspace?.id) selectWorkspace(target.id)
          setScan(undefined)
          setEditor({ application: app, fields: app, reviewFrom: scanLauncher.current })
        }} status={status}
        onRetry={() => { void scanFolder(scan.path) }} onSave={saveWorkspace} onClose={() => setScan(undefined)} />}
      {editor && workspace && <ApplicationEditor editing={Boolean(editor.application)} workspace={workspace} initial={editor.fields}
        reviewPorts={desktop.reviewPorts} excludeId={editor.application?.id}
        candidates={candidates} reviewNextDev={desktop.reviewNextDev} reviewFrom={editor.reviewFrom}
        onSave={saveApplication} onClose={() => setEditor(undefined)} />}
      {environment && <EnvironmentEditor desktop={desktop} {...environment} onClose={() => setEnvironment(undefined)} />}
      {settingsWorkspace && <WorkspaceSettings key={settingsWorkspace.id} desktop={desktop} workspace={settingsWorkspace} onClose={() => setSettingsWorkspaceId(undefined)}
        onRename={renameWorkspace} onDelete={deleteWorkspace} onEnvironment={() => {
          setSettingsWorkspaceId(undefined)
          setEnvironment({ workspacePath: settingsWorkspace.path, projectPath: settingsWorkspace.path })
        }} />}
      {removal && <Modal title="Remove service?" description="Boetheos will remove this service from your saved list. Your project files stay on disk." onClose={() => { if (!pending.remove) setRemoval(undefined) }}>
        {notice?.error && <p className="form-error" role="alert">{notice.text}</p>}
        <div className="modal-actions">
          <Button variant="outline" disabled={pending.remove} onClick={() => setRemoval(undefined)}>Cancel</Button>
          <Button variant="destructive" disabled={pending.remove} onClick={() => void runAction('remove', remove, 'Removed from Boetheos.')}>{pending.remove ? 'Removing…' : 'Remove'}</Button>
        </div>
      </Modal>}
      {pendingDiscard && <Modal title="Unsaved Markdown changes" description={`Your document has unsaved changes. Keep editing or discard them to ${pendingDiscard.destination}.`} onClose={() => setPendingDiscard(undefined)}>
        <div className="modal-actions">
          <Button variant="outline" onClick={() => setPendingDiscard(undefined)}>Keep editing</Button>
          <Button variant="destructive" onClick={() => {
            const action = pendingDiscard.action
            setPendingDiscard(undefined)
            setUnsavedDocument(false)
            action()
          }}>Discard and continue</Button>
        </div>
      </Modal>}
      {workspace && palette && <CommandPalette workspace={workspace} desktop={desktop} tables={tables}
        initial={palette} onClose={() => setPalette(undefined)} onShell={launchShell}
        onPage={openPage} onDatabase={table => browse(undefined, table)} />}
    </div>
    {(dockOpen || shellLaunch || Object.keys(counts).length > 0) && <Suspense fallback={<p role="status">Loading terminal…</p>}>
      <TerminalDock visible={dockOpen && !!workspace} onHide={hideDock} desktop={desktop}
        workspace={workspace} launch={shellLaunch} onCounts={setCounts} />
    </Suspense>}
    </div>
  )
}
