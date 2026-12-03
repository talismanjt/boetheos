const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const { discover, checkUpdates, inside } = require('./workspaces.cjs')
const processes = require('./processes.cjs')
const { readEnv, saveEnv } = require('./env-files.cjs')
const { createBackendService, inspectFolder } = require('./backend-service.cjs')

const devURL = !app.isPackaged && process.argv.includes('--dev-ui')
  ? 'http://127.0.0.1:5173/' : null
const indexFile = path.join(__dirname, '../dist/index.html')
const windowURL = devURL || pathToFileURL(indexFile).href
const backend = 'http://127.0.0.1:8090'
const backendService = createBackendService()
const workspaceRoots = new Set()
let backendFolder = null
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
  if (route === '/api/auth/logout') workspaceRoots.clear()
  let response
  try {
    response = await fetch(new URL(route, backend), {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new Error('Boetho could not reach Laravel at 127.0.0.1:8090. Start the backend and try again.')
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const validation = Object.values(data?.errors ?? {}).flat().find((value) => typeof value === 'string')
    throw new Error(validation || data?.message || `The backend returned HTTP ${response.status}.`)
  }
  if (!data) throw new Error('The Laravel backend did not return JSON.')
  if (route === '/api/workspaces' && method === 'GET' && Array.isArray(data.workspaces)) {
    workspaceRoots.clear()
    for (const workspace of data.workspaces) workspaceRoots.add(workspace.path)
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

handle('request', request)
handle('select-workspace', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Select a Boetho workspace',
    properties: ['openDirectory'],
  })
  if (result.canceled) return null
  const workspace = await discover(result.filePaths[0])
  workspaceRoots.add(workspace.path)
  return workspace
})
for (const [channel, action] of [['read-env', readEnv], ['save-env', saveEnv]]) {
  handle(channel, (workspacePath, ...args) => {
    if (!workspaceRoots.has(workspacePath) && workspacePath !== backendFolder) {
      throw new Error('Select this workspace before editing its environment.')
    }
    return action(workspacePath, ...args)
  })
}
const backendSettings = () => path.join(app.getPath('userData'), 'backend.json')
handle('select-backend-folder', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Select the Boetho Laravel backend folder',
    defaultPath: backendFolder ?? undefined,
    properties: ['openDirectory'],
  })
  if (result.canceled) return null
  backendFolder = await inspectFolder(result.filePaths[0])
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(backendSettings(), JSON.stringify({ folder: backendFolder }), 'utf8')
  return backendFolder
})
handle('start-backend', async (folder) => {
  if (typeof folder !== 'string' || folder !== backendFolder) {
    throw new Error('Select the Boetho backend folder before starting it.')
  }
  return backendService.start(folder)
})
handle('stop-backend', backendService.stop)
handle('backend-status', async () => {
  const status = await backendService.status()
  return { ...status, folder: status.folder ?? backendFolder }
})
handle('backend-logs', backendService.logs)
handle('start', processes.start)
handle('validate-project', inside)
handle('stop', processes.stop)
handle('status', processes.getStatus)
handle('logs', processes.getLogs)
handle('check-updates', checkUpdates)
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
    title: 'Boetho',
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
  app.whenReady().then(async () => {
    const settings = await fs.readFile(backendSettings(), 'utf8')
      .then(JSON.parse).catch(() => null)
    if (typeof settings?.folder === 'string' && path.isAbsolute(settings.folder)) {
      backendFolder = settings.folder
    }
    createWindow()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (event) => {
    if (allowQuit) return
    event.preventDefault()
    void Promise.allSettled([processes.stopAll(), backendService.stop()]).finally(() => {
      allowQuit = true
      app.quit()
    })
  })
}
