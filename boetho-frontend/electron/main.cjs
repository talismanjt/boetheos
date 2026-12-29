const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const { randomBytes } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const { discover, inside, nextDevelopment, prepareApplications } = require('./workspaces.cjs')
const processes = require('./processes.cjs')
const { createMigrationSettings } = require('./migration-settings.cjs')
const { createMigrationStarts } = require('./migration-starts.cjs')
const { readEnv, saveEnv, listEnvVariants, readEnvVariant, detectProjectFramework, setupEnvSafety, saveSetupEnv } = require('./env-files.cjs')
const { createLiveManager } = require('./live-manager.cjs')
const { reviewPorts, assertImportPorts, checkPort } = require('./port-checks.cjs')
const { createBackendService, findBackendFolder, inspectFolder } = require('./backend-service.cjs')
const { getGitSnapshot, getGitTrackingStatus, runGitAction, repositoryMatcher } = require('./git-workflow.cjs')
const { walk, readDocument, saveDocument } = require('./workspace-files.cjs')
const { createTerminalSettings } = require('./terminal.cjs')
const { createPtySessions } = require('./pty-sessions.cjs')
const { createDatabaseManager } = require('./database/manager.cjs')
const { preview, sqliteFile } = require('./database/settings.cjs')
const { runTool } = require('./tool-integrations/index.cjs')

const devURL = !app.isPackaged && process.argv.includes('--dev-ui')
  ? 'http://127.0.0.1:5173/' : null
const indexFile = path.join(__dirname, '../dist/index.html')
const windowURL = devURL || pathToFileURL(indexFile).href
const workspaceLifecycle = processes.makeWorkspaceLifecycle(processes)
const workspaceRoots = new Set()
let pickedRoot
const workspacePaths = new Map()
const registeredApplications = new Map()
let projectPorts = new Set()
let backendFolder = null
let preparationError
let backendStartup = Promise.resolve()
let applicationWrites = Promise.resolve()
let switchPending = false
const starting = new Set()
let workspaceEpoch = 0
let changingBackend = false

// Continue using the previous release's data directory after the display-name change.
const dataOverride = app.commandLine.getSwitchValue('user-data-dir')
app.setPath('userData', path.isAbsolute(dataOverride) ? dataOverride :
  path.join(app.getPath('appData'), app.isPackaged ? 'Boetho' : 'boetho'))
const backendService = createBackendService({ localDatabase: path.join(app.getPath('userData'), 'workspaces.sqlite') })
const live = createLiveManager({
  getRun: processes.getRun,
  open: url => shell.openExternal(url),
  reserved: port => projectPorts.has(port) || reservedPort(port),
})
const terminalSettings = createTerminalSettings(path.join(app.getPath('userData'), 'terminal-profile'))
const endpoints = [
  [/^\/api\/workspaces$/, ['GET', 'POST']],
  [/^\/api\/workspaces\/\d+$/, ['PATCH', 'DELETE']],
  [/^\/api\/workspaces\/\d+\/applications$/, ['POST']],
  [/^\/api\/applications\/\d+$/, ['PATCH', 'DELETE']],
]
let window
let allowQuit = false
let shuttingDown = false
let activeRoot
const catalog = path.join(app.getPath('userData'), 'workspaces.sqlite')
const migrationSettings = createMigrationSettings(path.join(app.getPath('userData'), 'laravel-migrations.json'),
  catalog, (service, target, options) => {
    const when = [options.start && 'before service starts', options.git && 'after verified branch switches'].filter(Boolean)
    const detail = [
      service.path, target.label, `Run php artisan migrate ${when.join(' and ')}.`,
      'Only approve trusted projects and branches. PHP code can change or delete data, including on other connections. Switching back does not undo migrations.',
      target.network && 'Confirm this server is a disposable local database. A local address can forward to a remote server.',
    ].filter(Boolean).join('\n\n')
    return dialog.showMessageBoxSync(window, {
      type: 'warning', message: `Allow migrations for ${service.name}?`, detail,
      buttons: ['Cancel', target.network ? 'Confirm disposable server' : 'Allow migrations'], defaultId: 0, cancelId: 0,
    }) === 1
  })
const migrationStarts = createMigrationStarts({ settings: migrationSettings, processes, current: currentService })
const databases = createDatabaseManager(async (root, id) => {
  await applicationWrites.catch(() => {})
  return workbenchFolder(root, id)
}, catalog)
const sessions = createPtySessions(event => {
  if (window && !window.webContents.isDestroyed() && window.webContents.getURL() === windowURL) {
    window.webContents.send('boetho:pty-event', event)
  }
})

function clearWorkbench() {
  activeRoot = undefined
  workspaceEpoch++
  return Promise.allSettled([sessions.closeAll(), databases.disconnect()])
}

function confirmSessions(root, serviceId, switching = false) {
  if (!root || !sessions.has(root, serviceId)) return
  const choice = dialog.showMessageBoxSync(window, {
    type: 'warning', buttons: ['Cancel', switching ? 'Continue' : 'Close and remove'],
    defaultId: 0, cancelId: 0, message: switching ? 'A terminal is active in this workspace.' : 'Close the associated terminals?',
    detail: switching ? 'Changing branches can affect running commands. Shells keep running.' :
      'Shell processes will stop. Shared tmux sessions will detach.',
  })
  if (choice !== 1) throw new Error('Action cancelled.')
}

async function request(route, { method = 'GET', body } = {}, { cacheWorkspaces = true } = {}) {
  if (typeof route !== 'string' || !endpoints.some(([pattern, verbs]) =>
    pattern.test(route) && verbs.includes(method))) {
    throw new Error('This request is unavailable.')
  }
  const requestEpoch = workspaceEpoch
  await backendStartup
  if (preparationError) throw new Error(preparationError)
  const { origin, headers } = await backendService.endpoint()
  let response
  try {
    response = await fetch(new URL(route, origin), {
      method,
      headers: {
        ...headers,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new Error('The local Boetheos API did not respond. Open API diagnostics for details.')
  }
  const deletedWorkspace = method === 'DELETE' && route.match(/^\/api\/workspaces\/(\d+)$/)
  if (response.ok && deletedWorkspace) {
    workspaceEpoch++
    const id = Number(deletedWorkspace[1])
    const root = workspacePaths.get(id)
    if (root) {
      void sessions.closeAll(root)
      void databases.disconnect(root)
      if (root === activeRoot) activeRoot = undefined
    }
    workspacePaths.delete(id)
    if (![...workspacePaths.values()].includes(root)) {
      workspaceRoots.delete(root)
      if (pickedRoot === root) pickedRoot = undefined
    }
    for (const [applicationId, entry] of registeredApplications) {
      if (entry.workspaceId === id) {
        live.remove([applicationId])
        registeredApplications.delete(applicationId)
      }
    }
  }
  const deletedApplication = method === 'DELETE' && route.match(/^\/api\/applications\/(\d+)$/)
  if (response.ok && deletedApplication) {
    workspaceEpoch++
    const id = Number(deletedApplication[1])
    const root = workspacePaths.get(registeredApplications.get(id)?.workspaceId)
    if (root) {
      void sessions.closeAll(root, id)
      void databases.disconnect(root, undefined, id)
    }
    live.remove([id])
    registeredApplications.delete(id)
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const validation = Object.values(data?.errors ?? {}).flat().find((value) => typeof value === 'string')
    throw new Error(validation || data?.message || `The backend returned HTTP ${response.status}.`)
  }
  if (!data) throw new Error('The Laravel backend did not return JSON.')
  if (cacheWorkspaces && route === '/api/workspaces' && method === 'GET' && requestEpoch === workspaceEpoch && Array.isArray(data.workspaces)) {
    workspaceRoots.clear()
    workspacePaths.clear()
    registeredApplications.clear()
    projectPorts.clear()
    for (const workspace of data.workspaces) {
      workspaceRoots.add(workspace.path)
      workspacePaths.set(workspace.id, workspace.path)
      registerApplications(workspace.id, workspace.applications)
    }
  }
  if (route === '/api/workspaces' && method === 'POST' && data.workspace) {
    workspaceEpoch++
    workspacePaths.set(data.workspace.id, data.workspace.path)
    workspaceRoots.add(data.workspace.path)
    registerApplications(data.workspace.id, data.workspace.applications)
    if (pickedRoot === data.workspace.path) pickedRoot = undefined
  }
  return data
}

function registerApplications(workspaceId, applications = []) {
  for (const application of applications) {
    registeredApplications.set(application.id, { workspaceId, application })
    if (application.port) projectPorts.add(application.port)
  }
}

function handle(channel, handler) {
  ipcMain.handle(`boetho:${channel}`, (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame?.parent ||
        event.senderFrame?.url !== windowURL) {
      throw new Error('Desktop action unavailable.')
    }
    return handler(...args)
  })
}

function ownedWorkspace(workspacePath) {
  if (!workspaceRoots.has(workspacePath)) {
    throw new Error('Select this workspace before accessing its files.')
  }
  return workspacePath
}

function serviceEntry(id) {
  const saved = registeredApplications.get(id)
  if (!Number.isSafeInteger(id) || !saved) throw new Error('Choose a saved service.')
  return { app: saved.application, workspaceId: saved.workspaceId, root: workspacePaths.get(saved.workspaceId) }
}

function currentService({ app, workspaceId, root }) {
  const current = registeredApplications.get(app.id)
  return !shuttingDown && !changingBackend && current?.workspaceId === workspaceId &&
    workspacePaths.get(workspaceId) === root &&
    ['path', 'command', 'port'].every(field => current.application[field] === app[field])
}

function cancelPending(id) {
  for (const request of starting) if (request.id === id) request.cancelled = true
}

function requireIdleLaunches() {
  if (starting.size || switchPending || migrationStarts.busy()) throw new Error('Wait for service startup and migrations to finish.')
}

async function forgetMigrations(ids) {
  await migrationSettings.forget(ids)
  for (const id of ids) migrationStarts.forget(id)
}

handle('get-migrations', async workspaceId => {
  await applicationWrites.catch(() => {})
  if (!Number.isSafeInteger(workspaceId)) throw new Error('Choose a saved workspace.')
  ownedWorkspace(workspacePaths.get(workspaceId))
  return migrationSettings.list([...registeredApplications.keys()].map(serviceEntry).filter(entry => entry.workspaceId === workspaceId))
})
handle('set-migration', (workspaceId, id, start, git) => {
  requireIdleLaunches()
  const saving = applicationWrites.catch(() => {}).then(async () => {
    const entry = serviceEntry(id)
    if (entry.workspaceId !== workspaceId || !currentService(entry) || processes.getRun(id)?.status === 'starting') {
      throw new Error('Wait for startup to finish and review this workspace.')
    }
    const result = await migrationSettings.set(entry, start, git)
    if (!git) migrationStarts.forget(id)
    return result
  })
  applicationWrites = saving
  return saving
})

handle('request', (route, options) => {
  const savingWorkspace = route === '/api/workspaces' && options?.method === 'POST'
  const changingWorkspace = typeof route === 'string' && /^\/api\/workspaces\/\d+$/.test(route)
  const removingWorkspace = changingWorkspace && options?.method === 'DELETE'
  const renamingWorkspace = changingWorkspace && options?.method === 'PATCH'
  const create = typeof route === 'string' && /^\/api\/workspaces\/\d+\/applications$/.test(route) && options?.method === 'POST'
  const changingApplication = typeof route === 'string' && /^\/api\/applications\/\d+$/.test(route)
  const update = changingApplication && options?.method === 'PATCH'
  const removeApplication = changingApplication && options?.method === 'DELETE'
  if (!savingWorkspace && !removingWorkspace && !renamingWorkspace && !create && !update && !removeApplication) return request(route, options)
  const saving = applicationWrites.catch(() => {}).then(async () => {
    if (removingWorkspace) {
      const workspaceId = Number(route.split('/')[3])
      confirmSessions(workspacePaths.get(workspaceId))
      for (const [id, service] of registeredApplications) if (service.workspaceId === workspaceId) cancelPending(id)
      return workspaceLifecycle.remove(async () => {
        const { workspaces } = await request('/api/workspaces', undefined, { cacheWorkspaces: false })
        return workspaces.find((workspace) => workspace.id === workspaceId)
      }, async () => {
        await forgetMigrations([...registeredApplications.keys()].filter(id => registeredApplications.get(id).workspaceId === workspaceId))
        return request(route, options)
      })
    }
    if (renamingWorkspace) return request(route, options)
    if (removeApplication) {
      const id = Number(route.split('/')[3])
      confirmSessions(workspacePaths.get(registeredApplications.get(id)?.workspaceId), id)
      cancelPending(id)
      return workspaceLifecycle.removeService(id, async () => {
        await forgetMigrations([id])
        return request(route, options)
      })
    }
    const { workspaces } = await request('/api/workspaces')
    let body = { ...options.body }
    let workspaceId
    if (savingWorkspace) {
      if (body.path !== pickedRoot && !workspaces.some((workspace) => workspace.path === body.path)) {
        throw new Error('Select the workspace folder before saving it.')
      }
      if (await inside(body.path, body.path) !== body.path) throw new Error('Select this folder again to update its location.')
      if (Array.isArray(body.applications)) {
        if (body.applications.length > 2000) throw new Error('Import at most 2,000 services at a time.')
        body.applications = await prepareApplications(workspaces, body.path, body.applications, { importing: true })
        await assertImportPorts({ workspaces, reserved: reservedPort, applications: body.applications, root: body.path })
      }
    } else {
      const id = Number(route.split('/')[3])
      const workspace = workspaces.find((entry) => create ? entry.id === id : entry.applications.some((service) => service.id === id))
      if (!workspace) throw new Error('This service or workspace is unavailable.')
      workspaceId = workspace.id
      const [prepared] = await prepareApplications(workspaces, workspace.path, [body], { editingId: update ? id : undefined })
      body = prepared
      assertDesktopPort(body.port)
      if (body.port != null && (create || registeredApplications.get(id)?.application.port !== body.port) &&
          (reservedPort(body.port) || await checkPort(body.port) !== 'free')) {
        throw new Error(`Port ${body.port} is no longer available. Check another port.`)
      }
      if (update && 'path' in body && registeredApplications.get(id)?.application.path !== body.path) {
        if (sessions.has(workspace.path, id)) throw new Error('Close service terminals before changing its folder.')
        void databases.disconnect(workspace.path, undefined, id)
      }
      if (update && ['command', 'path', 'port'].some(field => field in body && registeredApplications.get(id)?.application[field] !== body[field])) {
        if (processes.getRun(id)?.status === 'starting') throw new Error('Stop the service before changing its startup settings.')
        await forgetMigrations([id])
      }
    }
    const result = await request(route, { ...options, body })
    if (result.application) {
      workspaceEpoch++
      if (update) live.remove([result.application.id])
      processes.clearIssue(result.application.id)
      registerApplications(workspaceId, [result.application])
    }
    return result
  })
  applicationWrites = saving
  return saving
})

function isDesktopPort(port) {
  return port === backendService.port() || Boolean(devURL && port === 5173) || live.reserved(port)
}

const reservedPort = port => isDesktopPort(port) || processes.isPortReserved(port)

function assertDesktopPort(port) {
  if (port == null) return
  processes.validatePort(port)
  if (isDesktopPort(port)) {
    throw new Error(`Port ${port} is reserved by Boetheos. Choose a different port.`)
  }
}

handle('select-workspace', async () => {
  const epoch = workspaceEpoch
  const result = await dialog.showOpenDialog(window, {
    title: 'Select a Boetheos workspace',
    properties: ['openDirectory'],
  })
  if (result.canceled || epoch !== workspaceEpoch) return null
  const root = await inside(result.filePaths[0], result.filePaths[0])
  if (epoch !== workspaceEpoch) return null
  pickedRoot = root
  return pickedRoot
})
async function scanCatalog(workspacePath) {
  const { workspaces } = await request('/api/workspaces')
  if (workspacePath !== pickedRoot && !workspaces.some((workspace) => workspace.path === workspacePath)) {
    throw new Error('Select the workspace folder before scanning it.')
  }
  if (await inside(workspacePath, workspacePath) !== workspacePath) throw new Error('Select this folder again to update its location.')
  return workspaces
}
handle('review-ports', async (root, ports, selected, excludeId) => {
  const workspaces = await scanCatalog(root)
  if (excludeId != null && !workspaces.some(w => w.path === root && w.applications.some(a => a.id === excludeId))) {
    throw new Error('Review the saved service in its workspace.')
  }
  return reviewPorts({ workspaces, reserved: reservedPort, ports, selected, excludeId })
})
handle('scan-workspace', async (workspacePath) => {
  const workspaces = await scanCatalog(workspacePath)
  const reservedPorts = new Set(workspaces.flatMap((workspace) => workspace.applications.map((service) => service.port)))
  reservedPorts.add(backendService.port())
  if (devURL) reservedPorts.add(5173)
  return discover(workspacePath, {
    reservedPorts, workspaces,
    portIsBusy: async port => reservedPort(port) || await checkPort(port) !== 'free',
  })
})
handle('review-next-dev', async (workspacePath, projectPath, command, port) => {
  const folder = await inside(ownedWorkspace(workspacePath), projectPath)
  const next = await nextDevelopment(folder, command, port)
  if (!next) return null
  const busy = reservedPort(next.port) || await checkPort(next.port) !== 'free'
  return { ...next, busy }
})
for (const [channel, action] of [
  ['read-env', readEnv],
  ['setup-env-safety', setupEnvSafety],
  ['list-env-variants', listEnvVariants],
  ['read-env-variant', readEnvVariant],
  ['detect-project-framework', detectProjectFramework],
]) {
  handle(channel, (workspacePath, ...args) => {
    if (workspacePath !== backendFolder || action === setupEnvSafety) ownedWorkspace(workspacePath)
    return action(workspacePath, ...args)
  })
}
for (const [channel, save] of [['save-env', saveEnv], ['save-setup-env', saveSetupEnv]]) {
  handle(channel, (root, ...args) => {
    requireIdleLaunches()
    const saving = applicationWrites.catch(() => {}).then(() => {
      if (root !== backendFolder || save === saveSetupEnv) ownedWorkspace(root)
      if (shuttingDown || changingBackend) throw new Error('Reopen the workspace before saving.')
      return save(root, ...args)
    })
    applicationWrites = saving
    return saving
  })
}
const backendSettings = () => path.join(app.getPath('userData'), 'backend.json')
const bundledBackendRoot = () => path.join(app.getPath('userData'), 'backend')

async function isCurrentBackend(folder) {
  const middleware = path.join(folder, 'Modules/Workspaces/app/Http/Middleware/RequireDesktopConnection.php')
  return Boolean((await fs.stat(middleware).catch(() => null))?.isFile())
}

async function requireCurrentBackend(folder) {
  if (!await isCurrentBackend(folder)) {
    throw new Error('This Laravel source predates the local workspace catalog. Choose an updated Boetheos backend in API diagnostics.')
  }
}

handle('terminal-settings', terminalSettings.get)
handle('terminal-choose', () => terminalSettings.choose((options) => dialog.showOpenDialog(window, options)))
handle('terminal-reset', terminalSettings.reset)
handle('workbench-select', root => {
  if (root !== undefined) ownedWorkspace(root)
  if (activeRoot !== root) {
    activeRoot = root
    void databases.disconnect()
  }
})
function selectedRoot(root) {
  if (changingBackend || shuttingDown || root !== activeRoot) throw new Error('Select this workspace first.')
  return ownedWorkspace(root)
}
async function workbenchFolder(root, serviceId) {
  selectedRoot(root)
  const epoch = workspaceEpoch
  const service = registeredApplications.get(serviceId)
  if (serviceId !== undefined && (!service || workspacePaths.get(service.workspaceId) !== root)) {
    throw new Error('Choose a saved service in this workspace.')
  }
  const folder = service?.application.path ?? root
  if (await inside(root, root) !== root || await inside(root, folder) !== folder || epoch !== workspaceEpoch) {
    throw new Error('The workspace changed. Review the selected folder.')
  }
  selectedRoot(root)
  return folder
}
handle('pty-create', async (root, options) => {
  await applicationWrites.catch(() => {})
  const folder = await workbenchFolder(root, options.serviceId)
  return sessions.create(root, folder, options)
})
handle('pty-input', (root, id, text) => sessions.input(selectedRoot(root), id, text))
handle('pty-resize', (root, id, cols, rows) => sessions.resize(selectedRoot(root), id, cols, rows))
handle('pty-close', (root, id) => sessions.close(ownedWorkspace(root), id))
handle('pty-ack', (id, size) => sessions.ack(id, size))
handle('tool-run', async (root, id, action) => runTool(root, await workbenchFolder(root, id), action))
handle('db-preview', async (root, id, name) => preview(root, await workbenchFolder(root, id), id, name))
handle('db-choose', async (root, id) => {
  const folder = await workbenchFolder(root, id)
  const result = await dialog.showOpenDialog(window, {
    title: 'Choose a SQLite file inside the project', defaultPath: folder, properties: ['openFile'],
  })
  if (result.canceled) return null
  selectedRoot(root)
  return path.relative(folder, await sqliteFile(folder, result.filePaths[0], catalog))
})
handle('db-connect', (root, input) => databases.connect(selectedRoot(root), input))
handle('db-switch', (root, id, name) => databases.change(selectedRoot(root), id, name))
handle('db-read', (root, id, query) => databases.read(selectedRoot(root), id, query))
handle('db-disconnect', (root, id) => databases.disconnect(ownedWorkspace(root), id))
handle('terminal-open', (workspacePath, serviceId) => terminalSettings.open(async () => {
  const root = ownedWorkspace(workspacePath)
  const registered = registeredApplications.get(serviceId)
  if (!registered || workspacePaths.get(registered.workspaceId) !== root) {
    throw new Error('Choose a saved service in this workspace.')
  }
  const epoch = workspaceEpoch
  if (await inside(root, root) !== root) throw new Error('Select this workspace folder again.')
  const folder = await inside(root, registered.application.path)
  if (folder !== registered.application.path || epoch !== workspaceEpoch) {
    throw new Error('Reload the workspace before opening a terminal.')
  }
  return folder
}))

handle('workspace-tree', (workspacePath, compact) => walk(ownedWorkspace(workspacePath),
  compact === true ? { depth: 1, limit: 170 } : {}))
handle('list-documents', (workspacePath) => walk(ownedWorkspace(workspacePath), { docs: true, limit: 120 }))
handle('read-document', (workspacePath, relative) => readDocument(ownedWorkspace(workspacePath), relative))
handle('save-document', (workspacePath, relative, content, revision) =>
  saveDocument(ownedWorkspace(workspacePath), relative, content, revision))
handle('git-snapshot', (workspacePath, projectPath) => getGitSnapshot(ownedWorkspace(workspacePath), projectPath))
function pageNames(ids) {
  return live.pageIds(ids).map(id => {
    const service = registeredApplications.get(id)?.application
    return `${service?.name ?? 'Live page'} · :${processes.getRun(id)?.port}`
  })
}
handle('preview-switch', async (root, project) => {
  const belongs = await repositoryMatcher(ownedWorkspace(root), project)
  const services = await workspaceLifecycle.previewSwitch(belongs)
  const ids = services.map(service => service.id)
  const linked = live.pageIds(ids).filter(id => !ids.includes(id)).map(id => ({
    id, name: registeredApplications.get(id)?.application.name ?? 'Linked live page',
  }))
  return { services, linked, pages: pageNames(ids), ...await migrationSettings.preview(ids.map(serviceEntry)) }
})
handle('git-action', (workspacePath, projectPath, action) => {
  requireIdleLaunches()
  if (['switch', 'create-branch'].includes(action?.action)) confirmSessions(ownedWorkspace(workspacePath), undefined, true)
  if (action?.action !== 'switch') {
    const operation = applicationWrites.catch(() => {}).then(() => runGitAction(ownedWorkspace(workspacePath), projectPath, action))
    applicationWrites = operation
    return operation
  }
  if (!Array.isArray(action.expectedIds) || !action.expectedIds.every(Number.isSafeInteger)) throw new Error('Review the affected services.')
  let affected = []
  switchPending = true
  const switching = applicationWrites.catch(() => {}).then(() => runGitAction(
    ownedWorkspace(workspacePath), projectPath, action, (belongs, apply) => {
      if (shuttingDown) throw new Error('Boetheos is closing.')
      return workspaceLifecycle.switchRepository(belongs, apply, {
        expectedIds: action.expectedIds,
        async beforeStop(ids) {
          const preview = await migrationSettings.preview(ids.map(serviceEntry))
          if (preview.migrationRevision !== action.migrationRevision) {
            throw new Error('Migration settings changed. Review the branch switch again.')
          }
          if (JSON.stringify(action.pages) !== JSON.stringify(pageNames(ids))) {
            throw new Error('The live pages changed. Review the switch again.')
          }
          affected = ids
          live.switching(ids)
        },
        restartGroup(ready, stopped, cause, verify) {
          const entries = ready.map(({ id, restart }) => ({ ...serviceEntry(id), launch: restart }))
          const skipped = stopped.filter(item => !ready.some(({ id }) => id === item.id))
            .map(({ id, directory }) => ({ ...serviceEntry(id), cwd: directory }))
          return migrationStarts.startGroup(entries, cause, verify, skipped)
        },
      })
    },
  ))
  applicationWrites = switching
  return switching.finally(() => {
    switchPending = false
    if (affected.length && !shuttingDown) live.refresh(affected)
  })
})

async function bundledBackend(previousFolder) {
  const resources = path.join(process.resourcesPath, 'backend')
  if (!app.isPackaged || !(await fs.stat(path.join(resources, 'artisan')).catch(() => null))) return null
  const folder = path.join(bundledBackendRoot(), app.getVersion())
  const installed = await findBackendFolder([folder])
  if (installed) return installed
  const parent = path.dirname(folder)
  await fs.mkdir(parent, { recursive: true })
  const staging = await fs.mkdtemp(path.join(parent, '.prepare-'))
  try {
    await fs.cp(resources, staging, { recursive: true })
    // The installer archives only contain files, so reconstruct empty Laravel runtime directories.
    await Promise.all(['bootstrap/cache', 'storage/app/private', 'storage/app/public',
      'storage/framework/cache/data', 'storage/framework/sessions', 'storage/framework/views', 'storage/logs']
      .map((name) => fs.mkdir(path.join(staging, name), { recursive: true })))
    const previous = (await fs.readdir(parent))
      .filter((name) => /^\d+\.\d+\.\d+$/.test(name) && name !== app.getVersion())
      .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }))
    let copied = false
    const candidates = [...new Set([previousFolder, ...previous.map((name) => path.join(parent, name))].filter(Boolean))]
    for (const candidate of candidates) {
      const previousEnv = path.join(candidate, '.env')
      if (!(await fs.lstat(previousEnv).catch(() => null))?.isFile()) continue
      await fs.copyFile(previousEnv, path.join(staging, '.env'), constants.COPYFILE_EXCL)
      copied = true
      break
    }
    if (!copied) {
      const configuration = await fs.readFile(path.join(staging, '.env.example'), 'utf8')
      const initialized = configuration.replace(/^APP_DEBUG=.*$/m, 'APP_DEBUG=false')
        .replace(/^APP_KEY=.*$/m, 'APP_KEY=base64:' + randomBytes(32).toString('base64'))
        .replace(/^DB_CONNECTION=.*$/m, 'DB_CONNECTION=sqlite')
        .replace(/^DB_DATABASE=.*\r?\n/m, '')
      await fs.writeFile(path.join(staging, '.env'), initialized, { mode: 0o600, flag: 'wx' })
    }
    await fs.chmod(path.join(staging, '.env'), 0o600)
    await fs.rename(staging, folder)
    return fs.realpath(folder)
  } finally {
    await fs.rm(staging, { recursive: true, force: true })
  }
}

async function initializeBackend() {
  const settings = await fs.readFile(backendSettings(), 'utf8').then(JSON.parse).catch(() => null)
  const configured = typeof settings?.folder === 'string' ? settings.folder : undefined
  const previousBundled = app.isPackaged && configured && /^\d+\.\d+\.\d+$/.test(path.relative(bundledBackendRoot(), configured))
  backendFolder = await findBackendFolder([
    previousBundled ? null : configured,
    // Build-from-source and local upgrades can reuse an existing checkout.
    app.isPackaged ? null : path.join(__dirname, '../../boetho-backend'),
  ]) ?? await bundledBackend(previousBundled ? configured : undefined)
  if (!backendFolder) throw new Error('Select the Laravel backend folder in API diagnostics to finish setup.')
  if (app.isPackaged && !await isCurrentBackend(backendFolder)) {
    backendFolder = await bundledBackend(backendFolder) ?? backendFolder
  }
  await requireCurrentBackend(backendFolder)
  await backendService.start(backendFolder, projectPorts)
}

handle('select-backend-folder', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Select the Boetheos Laravel backend folder',
    defaultPath: backendFolder ?? undefined,
    properties: ['openDirectory'],
  })
  if (result.canceled) return null
  const folder = await inspectFolder(result.filePaths[0])
  await requireCurrentBackend(folder)
  if ([...workspaceRoots].some(root => sessions.has(root))) throw new Error('Close your terminals before changing the backend.')
  if (changingBackend || Object.keys(processes.getStatus()).some((id) => processes.isActive(Number(id)))) {
    throw new Error('Stop your running services before changing the Laravel backend.')
  }
  changingBackend = true
  const update = applicationWrites.catch(() => {}).then(async () => {
    await forgetMigrations([...registeredApplications.keys()])
    live.close()
    await clearWorkbench()
    workspaceEpoch++
    workspaceRoots.clear()
    workspacePaths.clear()
    registeredApplications.clear()
    projectPorts.clear()
    pickedRoot = undefined
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    await fs.writeFile(backendSettings(), JSON.stringify({ folder }), 'utf8')
    backendStartup = (async () => {
      await backendService.stop()
      backendFolder = folder
      preparationError = undefined
      await backendService.start(folder, projectPorts)
    })().catch((error) => { preparationError = error.message })
    await backendStartup
  }).finally(() => { changingBackend = false })
  applicationWrites = update
  await update
  return folder
})
handle('backend-status', async () => {
  const status = await backendService.status()
  if (preparationError) return { state: 'failed', folder: backendFolder, message: preparationError }
  return { ...status, folder: status.folder ?? backendFolder }
})
handle('backend-restart', async () => {
  await backendStartup
  const state = backendService.status().state
  if (changingBackend || state === 'running' || state === 'starting') return
  preparationError = undefined
  backendStartup = initializeBackend().catch((error) => { preparationError = error.message })
  await backendStartup
})
handle('backend-logs', backendService.logs)
function startService(entry, beforeSpawn) {
  const { app: application, workspaceId, root } = entry
  const applicationId = application.id
  if (shuttingDown) throw new Error('Boetheos is closing.')
  if (changingBackend) throw new Error('Wait for the Laravel backend to restart before starting services.')
  return workspaceLifecycle.start({ id: workspaceId, path: root }, application, async (previousDirectory, guard, signal) => {
    await backendStartup
    signal?.throwIfAborted()
    if (!currentService(entry)) {
      throw new Error('The saved service changed. Review its current settings before starting.')
    }
    if (await inside(root, root) !== root) throw new Error('Select this folder again to update its location.')
    if (previousDirectory && await inside(root, application.path) !== previousDirectory) {
      throw new Error('The service folder moved. Review its path before restarting it.')
    }
    if (application.port && application.port === backendService.port() && backendFolder) {
      projectPorts.add(application.port)
      backendStartup = (async () => {
        await backendService.stop()
        await backendService.start(backendFolder, projectPorts)
      })().catch((error) => { preparationError = error.message })
      await backendStartup
    }
    if (!currentService(entry)) throw new Error('The service changed. Review the workspace.')
    signal?.throwIfAborted()
    return processes.start(application, root, guard)
  }, beforeSpawn).then(() => live.refresh([applicationId]))
}

async function startBatch(ids, workspacePath) {
  if (!Array.isArray(ids) || ids.length > 2000 || new Set(ids).size !== ids.length) throw new Error('Review the selected services.')
  if (switchPending) throw new Error('Wait for the Git branch switch to finish before starting services.')
  const root = ownedWorkspace(workspacePath)
  const pending = ids.map(id => ({ id, entry: serviceEntry(id) }))
  if (pending.some(({ entry }) => entry.root !== root)) throw new Error('Save this service before starting it.')
  for (const request of pending) starting.add(request)
  try {
    await applicationWrites.catch(() => {})
    const results = await migrationStarts.startGroup(pending.map(request => ({
      ...request.entry,
      launch(guard) {
        if (request.cancelled) throw new Error('Startup cancelled.')
        return startService(request.entry, guard)
      },
    })))
    return results.map(result => result.status === 'rejected' ? result.reason.message || 'Could not start the service.' : null)
  } finally {
    for (const request of pending) starting.delete(request)
  }
}
handle('start-batch', startBatch)
handle('start', async (id, root) => {
  const [error] = await startBatch([id], root)
  if (error) throw new Error(error)
})
handle('validate-project', (workspacePath, projectPath) => inside(ownedWorkspace(workspacePath), projectPath))
handle('stop', (applicationId) => {
  if (!registeredApplications.has(applicationId)) throw new Error('This service is unavailable.')
  cancelPending(applicationId)
  return workspaceLifecycle.stop(applicationId).then(() => live.refresh([applicationId]))
})
handle('status', () => {
  const status = processes.getStatus(isDesktopPort)
  for (const [id, row] of Object.entries(status)) {
    row.live = live.issue(Number(id))
    row.waitingForPage = live.waiting(Number(id))
  }
  return status
})
handle('retry-live', (root, id) => {
  const registered = registeredApplications.get(id)
  if (!registered || workspacePaths.get(registered.workspaceId) !== ownedWorkspace(root) || !live.issue(id)) {
    throw new Error('Review the live page in its workspace.')
  }
  live.refresh([id], true)
})
handle('free-port', async (id, port) => {
  const freed = await processes.freePort(port, {
    eligible: () => {
      const state = processes.getStatus(isDesktopPort)[id]
      return !shuttingDown && !changingBackend && registeredApplications.has(id) &&
        state?.reason === 'port-in-use' && state.port === port
    },
    confirm: (pid) => dialog.showMessageBoxSync(window, {
      type: 'warning', buttons: ['Cancel', 'Free port'], defaultId: 0, cancelId: 0,
      message: `Stop process ${pid} on port ${port}?`,
      detail: 'This can close an application outside Boetheos. Save its work first.',
    }) === 1,
  })
  if (freed) processes.clearIssue(id)
  return freed
})
handle('logs', processes.getLogs)
handle('open-live', (root, target) => {
  ownedWorkspace(root)
  if (shuttingDown || changingBackend || !Array.isArray(target?.dependencies) || target.dependencies.length > 8) {
    throw new Error('Select a local site and up to eight HTTP dependencies.')
  }
  const ids = [target.id, ...target.dependencies]
  if (new Set(ids).size !== ids.length || !ids.every(id => {
    const registered = registeredApplications.get(id)
    return registered && workspacePaths.get(registered.workspaceId) === root && processes.isActive(id)
  })) throw new Error('Start the selected site and its dependencies in this workspace.')
  return live.open(target)
})
handle('check-updates', (projectPath, workspacePath) => getGitTrackingStatus(ownedWorkspace(workspacePath), projectPath))
handle('open', async (port) => {
  processes.validatePort(port)
  const ipv4 = await processes.probe(port, '127.0.0.1')
  const host = ipv4 ? '127.0.0.1' : '[::1]'
  if (!ipv4 && !(await processes.probe(port, '::1'))) {
    throw new Error('No application is listening on that port.')
  }
  return shell.openExternal(`http://${host}:${port}/`)
})

function confirmQuit() {
  return !window || !sessions.has() || dialog.showMessageBoxSync(window, {
    type: 'warning', buttons: ['Cancel', 'Close terminals and continue'],
    defaultId: 0, cancelId: 0, message: 'Close active shells?',
    detail: 'Local shells will stop and tmux will detach.',
  }) === 1
}

function createWindow() {
  window = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 640,
    minHeight: 540,
    title: 'Boetheos',
    backgroundColor: '#09090b',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('render-process-gone', clearWorkbench)
  window.webContents.on('will-prevent-unload', event => {
    if (allowQuit || shuttingDown || confirmQuit()) event.preventDefault()
  })
  window.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace && activeRoot) void clearWorkbench()
  })
  for (const name of ['will-navigate', 'will-redirect']) {
    window.webContents.on(name, (event, target) => {
      if (target !== windowURL) event.preventDefault()
    })
  }
  window.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) =>
    callback(false))
  window.webContents.session.setPermissionCheckHandler(() => false)
  window.on('closed', () => { window = undefined })
  void window.loadURL(windowURL)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.whenReady().then(() => {
    void fs.rm(path.join(app.getPath('userData'), 'remembered-session'), { force: true }).catch(() => {})
    backendStartup = initializeBackend().catch((error) => { preparationError = error.message })
    createWindow()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (event) => {
    if (allowQuit) return
    event.preventDefault()
    if (shuttingDown || !confirmQuit()) return
    shuttingDown = true
    live.close()
    void Promise.allSettled([clearWorkbench(), workspaceLifecycle.cancelStarts()]).then(() =>
      Promise.allSettled([processes.stopAll(), backendStartup.finally(() => backendService.stop())])).finally(() => {
      allowQuit = true
      app.quit()
    })
  })
}
