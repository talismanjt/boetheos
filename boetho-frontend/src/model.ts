import type { GitActionRequest, GitSnapshot } from './components/git-workflow-model'
import type { DatabaseBridge, ProcessStatus, ServiceBridge, TerminalBridge, ToolsBridge } from './workbench-model'
export type { ProcessStatus } from './workbench-model'

export type ApplicationFields = {
  name: string
  path: string
  command: string
  port: number | null
}

export type Application = ApplicationFields & { id: number }

export type Workspace = {
  id: number
  name: string
  path: string
  applications: Application[]
}

export type Discovery = {
  name: string
  path: string
  environment?: Array<{ folder: string; hint: string }>
  applications: Array<ApplicationFields & {
    scripts?: string[]
    portKind?: 'next' | 'vite' | 'laravel' | 'reverb' | 'fixed'
    defaultPort?: number
    conflict?: string
    nextPortSource?: 'script' | 'suggested'
    savedNext?: { id: number; name: string; command: string; port: number | null; workspace: string }
  }>
  warning?: string
}

export type Log = {
  time: string
  stream: 'stdout' | 'stderr' | 'system'
  message: string
}

export type EnvironmentFiles = {
  content: string | null
  example: string | null
  revision: string | null
}

export type BackendStatus = {
  state: 'stopped' | 'starting' | 'running' | 'failed'
  folder: string | null
  message?: string
}

export type FileEntry = {
  name: string
  path: string
  kind: 'directory' | 'file'
  children?: FileEntry[]
  limited?: boolean
}


export type GitStatus = {
  status: 'current' | 'behind' | 'unavailable'
  behind: number
  ahead: number
  message?: string
}

export type TerminalSettings = {
  available: boolean
  label: string
  application: string | null
  isDefault: boolean
}

export type Desktop = DatabaseBridge & TerminalBridge & ToolsBridge & ServiceBridge & {
  selectWorkbench: (root?: string) => Promise<void>
  selectWorkspace: () => Promise<string | null>
  scanWorkspace: (path: string) => Promise<Discovery>
  validateProject: (workspacePath: string, projectPath: string) => Promise<string>
  readEnv: (workspacePath: string, projectPath: string) => Promise<EnvironmentFiles>
  listEnvVariants: (workspacePath: string, projectPath: string) => Promise<string[]>
  readEnvVariant: (workspacePath: string, projectPath: string, filename: string) => Promise<{ content: string | null; revision: string | null }>
  detectProjectFramework: (workspacePath: string, projectPath: string) => Promise<'laravel' | null>
  saveEnv: (workspacePath: string, projectPath: string, content: string, revision: string | null, filename?: string) => Promise<{ revision: string }>
  selectBackendFolder: () => Promise<string | null>
  getBackendStatus: () => Promise<BackendStatus>
  restartBackend?: () => Promise<void>
  getBackendLogs: () => Promise<Log[]>
  getTerminalSettings: () => Promise<TerminalSettings>
  chooseTerminal: () => Promise<TerminalSettings | null>
  resetTerminal: () => Promise<TerminalSettings>
  openTerminal: (workspacePath: string, serviceId: number) => Promise<void>
  getWorkspaceTree: (path: string, compact: boolean) => Promise<{ entries: FileEntry[]; truncated: boolean }>
  listDocuments: (path: string) => Promise<{ entries: FileEntry[]; truncated: boolean }>
  readDocument: (path: string, relative: string) => Promise<{ content: string; revision: string }>
  saveDocument: (path: string, relative: string, content: string, revision: string) => Promise<{ revision: string }>
  getGitSnapshot: (workspacePath: string, projectPath: string) => Promise<GitSnapshot>
  runGitAction: (workspacePath: string, projectPath: string, request: GitActionRequest) => Promise<{ output: string }>
  request: <T>(
    path: string,
    options?: { method?: string; body?: unknown },
  ) => Promise<T>
  start: (application: Application, workspacePath: string) => Promise<void>
  stop: (id: number) => Promise<void>
  getStatus: () => Promise<Record<string, ProcessStatus>>
  getLogs: (id: number) => Promise<Log[]>
  open: (port: number) => Promise<void>
  checkUpdates: (path: string, workspacePath: string) => Promise<GitStatus>
}

declare global {
  interface Window {
    boetho?: Desktop
  }
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
