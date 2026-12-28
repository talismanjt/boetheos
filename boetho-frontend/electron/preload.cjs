const { contextBridge, ipcRenderer } = require('electron')

const invoke = (channel, ...args) => ipcRenderer.invoke(`boetho:${channel}`, ...args)
contextBridge.exposeInMainWorld('boetho', {
  selectWorkbench: root => invoke('workbench-select', root),
  ptyPlatform: process.platform,
  ptyCreate: (root, options) => invoke('pty-create', root, options),
  ptyInput: (root, id, text) => invoke('pty-input', root, id, text),
  ptyResize: (root, id, cols, rows) => invoke('pty-resize', root, id, cols, rows),
  ptyClose: (root, id) => invoke('pty-close', root, id),
  ptyAck: (id, size) => invoke('pty-ack', id, size),
  onPty: callback => {
    const receive = (_event, data) => callback(data)
    ipcRenderer.on('boetho:pty-event', receive)
    return () => { ipcRenderer.removeListener('boetho:pty-event', receive) }
  },
  dbPreview: (root, id, name) => invoke('db-preview', root, id, name),
  dbChoose: (root, id) => invoke('db-choose', root, id),
  dbConnect: (root, input) => invoke('db-connect', root, input),
  dbSwitch: (root, id, database) => invoke('db-switch', root, id, database),
  dbRead: (root, id, query) => invoke('db-read', root, id, query),
  dbDisconnect: (root, id) => invoke('db-disconnect', root, id),
  runTool: (root, id, action) => invoke('tool-run', root, id, action),
  request: (route, options) => invoke('request', route, options),
  selectWorkspace: () => invoke('select-workspace'),
  scanWorkspace: (path) => invoke('scan-workspace', path),
  reviewPorts: (root, ports, selected, excludeId) => invoke('review-ports', root, ports, selected, excludeId),
  setupEnvSafety: (root, folder, filename, targets) => invoke('setup-env-safety', root, folder, filename, targets),
  saveSetupEnv: (root, folder, selected, revision, filename, targets, templateRevision) =>
    invoke('save-setup-env', root, folder, selected, revision, filename, targets, templateRevision),
  previewSwitch: (root, project) => invoke('preview-switch', root, project),
  openLive: (root, target) => invoke('open-live', root, target),
  retryLive: (root, id) => invoke('retry-live', root, id),
  reviewNextDev: (root, folder, command, port) => invoke('review-next-dev', root, folder, command, port),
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
  freePort: (id, port) => invoke('free-port', id, port),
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
