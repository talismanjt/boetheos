const { contextBridge, ipcRenderer } = require('electron')

const invoke = (channel, ...args) => ipcRenderer.invoke(`boetho:${channel}`, ...args)
contextBridge.exposeInMainWorld('boetho', {
  request: (route, options) => invoke('request', route, options),
  selectWorkspace: () => invoke('select-workspace'),
  scanWorkspace: (path) => invoke('scan-workspace', path),
  validateProject: (workspacePath, projectPath) => invoke('validate-project', workspacePath, projectPath),
  readEnv: (workspacePath, projectPath) => invoke('read-env', workspacePath, projectPath),
  listEnvVariants: (workspacePath, projectPath) => invoke('list-env-variants', workspacePath, projectPath),
  readEnvVariant: (workspacePath, projectPath, filename) => invoke('read-env-variant', workspacePath, projectPath, filename),
  detectProjectFramework: (workspacePath, projectPath) => invoke('detect-project-framework', workspacePath, projectPath),
  saveEnv: (workspacePath, projectPath, text, revision, filename) =>
    invoke('save-env', workspacePath, projectPath, text, revision, filename),
  selectBackendFolder: () => invoke('select-backend-folder'),
  getBackendStatus: () => invoke('backend-status'),
  restartBackend: () => invoke('backend-restart'),
  getBackendLogs: () => invoke('backend-logs'),
  getTerminalSettings: () => invoke('terminal-settings'),
  chooseTerminal: () => invoke('terminal-choose'),
  resetTerminal: () => invoke('terminal-reset'),
  freePort: (port) => invoke('free-port', port),
  openTerminal: (workspacePath, serviceId) => invoke('terminal-open', workspacePath, serviceId),
  getWorkspaceTree: (path, compact) => invoke('workspace-tree', path, compact),
  listDocuments: (path) => invoke('list-documents', path),
  readDocument: (path, relative) => invoke('read-document', path, relative),
  saveDocument: (path, relative, content, revision) =>
    invoke('save-document', path, relative, content, revision),
  getGitSnapshot: (workspacePath, projectPath) => invoke('git-snapshot', workspacePath, projectPath),
  runGitAction: (workspacePath, projectPath, request) => invoke('git-action', workspacePath, projectPath, request),
  start: (application, workspacePath) => invoke('start', application?.id, workspacePath),
  stop: (id) => invoke('stop', id),
  getStatus: () => invoke('status'),
  getLogs: (id) => invoke('logs', id),
  open: (port) => invoke('open', port),
  checkUpdates: (projectPath, workspacePath) => invoke('check-updates', projectPath, workspacePath),
})
