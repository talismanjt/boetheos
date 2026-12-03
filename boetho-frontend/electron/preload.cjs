const { contextBridge, ipcRenderer } = require('electron')

const invoke = (channel, ...args) => ipcRenderer.invoke(`boetho:${channel}`, ...args)
contextBridge.exposeInMainWorld('boetho', {
  request: (route, options) => invoke('request', route, options),
  selectWorkspace: () => invoke('select-workspace'),
  validateProject: (workspacePath, projectPath) => invoke('validate-project', workspacePath, projectPath),
  readEnv: (workspacePath, projectPath) => invoke('read-env', workspacePath, projectPath),
  saveEnv: (workspacePath, projectPath, text, revision) =>
    invoke('save-env', workspacePath, projectPath, text, revision),
  selectBackendFolder: () => invoke('select-backend-folder'),
  startBackend: (folder) => invoke('start-backend', folder),
  stopBackend: () => invoke('stop-backend'),
  getBackendStatus: () => invoke('backend-status'),
  getBackendLogs: () => invoke('backend-logs'),
  start: (application, workspacePath) => invoke('start', application, workspacePath),
  stop: (id) => invoke('stop', id),
  getStatus: () => invoke('status'),
  getLogs: (id) => invoke('logs', id),
  open: (port) => invoke('open', port),
  checkUpdates: (projectPath, workspacePath) => invoke('check-updates', projectPath, workspacePath),
})
