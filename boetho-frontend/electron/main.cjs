const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const { randomBytes } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const { discover, inside } = require('./workspaces.cjs')
const processes = require('./processes.cjs')
const { readEnv, saveEnv, listEnvVariants, readEnvVariant } = require('./env-files.cjs')
const { createBackendService, findBackendFolder, inspectFolder } = require('./backend-service.cjs')
const { getGitSnapshot, getGitTrackingStatus, runGitAction } = require('./git-workflow.cjs')
const { walk, readDocument, saveDocument } = require('./workspace-files.cjs')

const devURL = !app.isPackaged && process.argv.includes('--dev-ui')
  ? 'http://127.0.0.1:5173/' : null
const indexFile = path.join(__dirname, '../dist/index.html')
const windowURL = devURL || pathToFileURL(indexFile).href
const backendService = createBackendService()
const workspaceRoots = new Set()
const pickedRoots = new Set()
const workspacePaths = new Map()
const guideNames = ['workspace-guide.md', 'install.md', 'architecture.md', 'enterprise-sprint.md', 'releases.md', 'release-0.2.0.md', 'nexus-sprint.md']
let projectPorts = new Set()
let backendFolder = null
let preparationError
let backendStartup = Promise.resolve()
let guidePreparation
let applicationWrites = Promise.resolve()
let workspaceEpoch = 0

// Continue using the previous release's data directory after the display-name change.
const dataOverride = app.commandLine.getSwitchValue('user-data-dir')
app.setPath('userData', path.isAbsolute(dataOverride) ? dataOverride :
  path.join(app.getPath('appData'), app.isPackaged ? 'Boetho' : 'boetho'))
const endpoints = [
  [/^\/api\/auth\/(register|login|logout)$/, ['POST']],
  [/^\/api\/auth\/me$/, ['GET']],
  [/^\/api\/workspaces$/, ['GET', 'POST']],
  [/^\/api\/workspaces\/\d+$/, ['DELETE']],
  [/^\/api\/workspaces\/\d+\/applications$/, ['POST']],
  [/^\/api\/applications\/\d+$/, ['PATCH', 'DELETE']],
]
let window
let allowQuit = false

async function request(route, { method = 'GET', body, token } = {}) {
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
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new Error('The local Boetheos API did not respond. Open API diagnostics for details.')
  }
  if (response.ok && route === '/api/auth/logout') {
    workspaceEpoch++
    workspaceRoots.clear()
    pickedRoots.clear()
    workspacePaths.clear()
    projectPorts.clear()
  }
  const deletedWorkspace = method === 'DELETE' && route.match(/^\/api\/workspaces\/(\d+)$/)
  if (response.ok && deletedWorkspace) {
    workspaceEpoch++
    const id = Number(deletedWorkspace[1])
    workspaceRoots.delete(workspacePaths.get(id))
    pickedRoots.delete(workspacePaths.get(id))
    workspacePaths.delete(id)
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const validation = Object.values(data?.errors ?? {}).flat().find((value) => typeof value === 'string')
    throw new Error(validation || data?.message || `The backend returned HTTP ${response.status}.`)
  }
  if (!data) throw new Error('The Laravel backend did not return JSON.')
  if (route === '/api/workspaces' && method === 'GET' && requestEpoch === workspaceEpoch && Array.isArray(data.workspaces)) {
    workspaceRoots.clear()
    workspacePaths.clear()
    projectPorts.clear()
    for (const workspace of data.workspaces) {
      workspaceRoots.add(workspace.path)
      workspacePaths.set(workspace.id, workspace.path)
      for (const project of workspace.applications ?? []) if (project.port) projectPorts.add(project.port)
    }
  }
  if (route === '/api/workspaces' && method === 'POST' && data.workspace) {
    workspaceEpoch++
    workspacePaths.set(data.workspace.id, data.workspace.path)
    workspaceRoots.add(data.workspace.path)
    pickedRoots.delete(data.workspace.path)
  }
  return data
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
  if (!workspaceRoots.has(workspacePath) && !pickedRoots.has(workspacePath)) {
    throw new Error('Select this workspace before accessing its files.')
  }
  return workspacePath
}

handle('request', (route, options) => {
  if (route === '/api/workspaces' && options?.method === 'POST') ownedWorkspace(options.body?.path)
  const create = typeof route === 'string' && /^\/api\/workspaces\/\d+\/applications$/.test(route) && options?.method === 'POST'
  const update = typeof route === 'string' && /^\/api\/applications\/\d+$/.test(route) && options?.method === 'PATCH'
  if ((!create && !update) || options.body?.port == null) return request(route, options)
  const port = options.body.port
  processes.validatePort(port)
  const saving = applicationWrites.catch(() => {}).then(async () => {
    const { workspaces } = await request('/api/workspaces', { token: options.token })
    const applicationId = update ? Number(route.split('/').at(-1)) : undefined
    if (port === backendService.port() || workspaces.some((workspace) =>
      workspace.applications?.some((entry) => entry.id !== applicationId && entry.port === port))) {
      throw new Error(`Port ${port} is already in use by a configured application or the Boetheos API.`)
    }
    return request(route, options)
  })
  applicationWrites = saving
  return saving
})
handle('select-workspace', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Select a Boetheos workspace',
    properties: ['openDirectory'],
  })
  if (result.canceled) return null
  const workspace = await discover(result.filePaths[0])
  pickedRoots.add(workspace.path)
  return workspace
})
for (const [channel, action] of [['read-env', readEnv], ['save-env', saveEnv], ['list-env-variants', listEnvVariants], ['read-env-variant', readEnvVariant]]) {
  handle(channel, (workspacePath, ...args) => {
    if (workspacePath !== backendFolder) ownedWorkspace(workspacePath)
    return action(workspacePath, ...args)
  })
}
const backendSettings = () => path.join(app.getPath('userData'), 'backend.json')
const notesDirectory = () => path.join(app.getPath('userData'), 'guides', app.getVersion())
const shippedNotes = () => app.isPackaged ? path.join(process.resourcesPath, 'guides') : path.join(__dirname, '../../docs')

function prepareGuides() {
  guidePreparation ??= (async () => {
    const folder = notesDirectory()
    await fs.mkdir(folder, { recursive: true })
    for (const name of guideNames) {
      await fs.copyFile(path.join(shippedNotes(), name), path.join(folder, name), constants.COPYFILE_EXCL)
        .catch((error) => { if (error.code !== 'EEXIST') throw error })
    }
    return folder
  })().catch((error) => {
    guidePreparation = undefined
    throw error
  })
  return guidePreparation
}

async function documentRoot(source, workspacePath, relative) {
  if (source === 'guide' && guideNames.includes(relative)) return prepareGuides()
  if (source === 'workspace') return ownedWorkspace(workspacePath)
  throw new Error('Select a document from the library.')
}

handle('workspace-tree', (workspacePath, compact) => walk(ownedWorkspace(workspacePath),
  compact === true ? { depth: 1, limit: 170 } : {}))
handle('list-documents', async (workspacePath) => {
  await prepareGuides()
  const workspace = workspacePath ? await walk(ownedWorkspace(workspacePath), { docs: true, limit: 120 }) : null
  return {
    guide: guideNames.map((name) => ({ name, path: name, kind: 'file' })),
    workspace: workspace?.entries ?? [],
    truncated: workspace?.truncated ?? false,
  }
})
handle('read-document', async (source, workspacePath, relative) =>
  readDocument(await documentRoot(source, workspacePath, relative), relative))
handle('save-document', async (source, workspacePath, relative, content, revision) =>
  saveDocument(await documentRoot(source, workspacePath, relative), relative, content, revision))
handle('git-snapshot', (workspacePath, projectPath) => getGitSnapshot(ownedWorkspace(workspacePath), projectPath))
handle('git-action', (workspacePath, projectPath, action) => runGitAction(ownedWorkspace(workspacePath), projectPath, action))

async function bundledBackend() {
  const resources = path.join(process.resourcesPath, 'backend')
  if (!app.isPackaged || !(await fs.stat(path.join(resources, 'artisan')).catch(() => null))) return null
  const folder = path.join(app.getPath('userData'), 'backend', app.getVersion())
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
    for (const name of previous) {
      const previousEnv = path.join(parent, name, '.env')
      if (!(await fs.lstat(previousEnv).catch(() => null))?.isFile()) continue
      await fs.copyFile(previousEnv, path.join(staging, '.env'), constants.COPYFILE_EXCL)
      copied = true
      break
    }
    if (!copied) {
      const configuration = await fs.readFile(path.join(staging, '.env.example'), 'utf8')
      const initialized = configuration.replace(/^APP_DEBUG=.*$/m, 'APP_DEBUG=false')
        .replace(/^APP_KEY=.*$/m, 'APP_KEY=base64:' + randomBytes(32).toString('base64'))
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
  backendFolder = await findBackendFolder([
    settings?.folder,
    // Build-from-source and local upgrades can reuse an existing checkout.
    app.isPackaged ? null : path.join(__dirname, '../../boetho-backend'),
  ]) ?? await bundledBackend()
  if (backendFolder) await backendService.start(backendFolder, projectPorts)
  else preparationError = 'Select the Laravel backend folder in API diagnostics to finish setup.'
}

handle('select-backend-folder', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Select the Boetheos Laravel backend folder',
    defaultPath: backendFolder ?? undefined,
    properties: ['openDirectory'],
  })
  if (result.canceled) return null
  const folder = await inspectFolder(result.filePaths[0])
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(backendSettings(), JSON.stringify({ folder }), 'utf8')
  backendStartup = (async () => {
    await backendService.stop()
    backendFolder = folder
    preparationError = undefined
    await backendService.start(folder, projectPorts)
  })().catch((error) => { preparationError = error.message })
  await backendStartup
  return folder
})
handle('backend-status', async () => {
  const status = await backendService.status()
  if (preparationError) return { state: 'failed', folder: backendFolder, message: preparationError }
  return { ...status, folder: status.folder ?? backendFolder }
})
handle('backend-logs', backendService.logs)
handle('start', async (application, workspacePath) => {
  const root = ownedWorkspace(workspacePath)
  if (application?.port && application.port === backendService.port() && backendFolder) {
    projectPorts.add(application.port)
    backendStartup = (async () => {
      await backendService.stop()
      await backendService.start(backendFolder, projectPorts)
    })().catch((error) => { preparationError = error.message })
    await backendStartup
  }
  return processes.start(application, root)
})
handle('validate-project', (workspacePath, projectPath) => inside(ownedWorkspace(workspacePath), projectPath))
handle('stop', processes.stop)
handle('status', processes.getStatus)
handle('logs', processes.getLogs)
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
    backendStartup = initializeBackend().catch((error) => { preparationError = error.message })
    createWindow()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (event) => {
    if (allowQuit) return
    event.preventDefault()
    void Promise.allSettled([processes.stopAll(), backendStartup.finally(() => backendService.stop())]).finally(() => {
      allowQuit = true
      app.quit()
    })
  })
}
