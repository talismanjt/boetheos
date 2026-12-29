import type { DatabaseEngine } from './database-presets'

export type ProcessStatus = {
  status: 'starting' | 'running' | 'stopped' | 'failed' | 'conflict'
  message?: string
  reason?: 'duplicate' | 'missing-tool' | 'port-in-use' | 'reserved' | 'port-mismatch' | 'slow' | 'early-exit' | 'migrating' | 'migration'
  ownerId?: number
  port?: number | null
  live?: string
  waitingForPage?: boolean
}

export type NextDevReview = {
  port: number
  command: string
  source: 'script' | 'command' | 'suggested'
  busy: boolean
}

export type PortChoice = {
  port: number
  state: 'free' | 'selected' | 'assigned' | 'reserved' | 'busy' | 'unknown'
  owner?: string
}

export type LiveTarget = { id: number; entry: string; dependencies: number[]; health?: Record<number, string> }
export type SetupTargets = Record<string, number | boolean | undefined>
export type SetupFile = {
  allowed: boolean
  reason?: string
  revision?: string | null
  templateRevision?: string
  review?: { keys: string[]; warnings: string[]; changes: { key: string; value: string }[]; blocked: boolean }
}
export type MigrationSetting = { id: number; start: boolean; git: boolean; review?: boolean }
export type SwitchPreview = {
  services: Array<{ id: number; name: string }>
  linked: Array<{ id: number; name: string }>
  migrations?: Array<{ id: number; name: string }>
  migrationRevision?: string
  pages: string[]
}

export type ServiceBridge = {
  getMigrations: (workspaceId: number) => Promise<MigrationSetting[]>
  setMigration: (workspaceId: number, id: number, start: boolean, git: boolean) => Promise<MigrationSetting>
  startBatch: (ids: number[], root: string) => Promise<Array<string | null>>
  reviewPorts: (root: string, ports: number[], selected: number[], excludeId?: number) => Promise<PortChoice[]>
  setupEnvSafety: (root: string, folder: string, filename: string, targets: SetupTargets) => Promise<SetupFile>
  saveSetupEnv: (root: string, folder: string, selected: string[], revision: string | null, filename: string, targets: SetupTargets, templateRevision?: string) => Promise<{ revision: string }>
  previewSwitch: (root: string, project: string) => Promise<SwitchPreview>
  openLive: (root: string, target: LiveTarget) => Promise<void>
  retryLive: (root: string, id: number) => Promise<void>
  reviewNextDev: (root: string, folder: string, command: string, port: number | null) => Promise<NextDevReview | null>
  freePort: (id: number, port: number) => Promise<boolean>
}

export type ConnectionInput = {
  engine: DatabaseEngine
  database: string
  host?: string
  port?: number
  user?: string
  password?: string
  serviceId?: number
  filename?: string
  revision?: string
}
export type TableRef = { schema: string; name: string }
export type DbConnection = { id: string; databases: string[]; tables: TableRef[] }
export type ReadPage = {
  table: TableRef
  sort?: { column: string; descending: boolean }
  filters?: { column: string; op: 'eq' | 'lt' | 'gt' | 'contains' | 'null' | 'notNull'; value?: string }[]
  cursor?: string
}
export type TablePage = {
  columns: { name: string; type: string; primary: boolean; nullable: boolean }[]
  indexes: { name: string; columns: string[]; unique: boolean }[]
  relations: { columns: string[]; target: TableRef; targetColumns: string[] }[]
  rows: (string | null)[][]
  next?: string
  warning?: string
}
export type DatabaseBridge = {
  dbPreview: (root: string, serviceId: number, filename: string) => Promise<ConnectionInput>
  dbChoose: (root: string, serviceId?: number) => Promise<string | null>
  dbConnect: (root: string, input: ConnectionInput) => Promise<DbConnection>
  dbSwitch: (root: string, id: string, database: string) => Promise<DbConnection>
  dbRead: (root: string, id: string, query: ReadPage) => Promise<TablePage>
  dbDisconnect: (root: string, id?: string) => Promise<void>
}

export type ShellRequest = { serviceId?: number; tmux?: string; command?: string; shell?: 'powershell' | 'cmd' }
export type PtyEvent = { id: string; data?: string; exit?: number }
export type TerminalBridge = {
  ptyPlatform: string
  ptyCreate: (root: string, request: ShellRequest) => Promise<string>
  ptyInput: (root: string, id: string, data: string) => Promise<void>
  ptyResize: (root: string, id: string, cols: number, rows: number) => Promise<void>
  ptyClose: (root: string, id: string) => Promise<void>
  ptyAck: (id: string, size: number) => Promise<void>
  onPty: (listener: (event: PtyEvent) => void) => () => void
}

export type ToolAction =
  | { kind: 'discover' }
  | { kind: 'editor'; editor: 'code' | 'cursor' | 'codium'; file: string; line: number }
  | { kind: 'github' | 'compose' | 'bruno' }
  | { kind: 'githubOpen'; url: string }
  | { kind: 'dbeaver'; connection: string }
  | { kind: 'mailpit'; port: number }
export type ToolResult = {
  text: string
  links?: { label: string; url: string }[]
  available?: string[]
  scripts?: string[]
}
export type ToolsBridge = {
  runTool: (root: string, serviceId: number | undefined, action: ToolAction) => Promise<ToolResult>
}
