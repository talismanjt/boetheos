import type { Application, ApplicationFields, Desktop, ProcessStatus, Workspace } from './model'

export const logLayouts = [1, 2, 4, 6] as const
export type LogLayout = typeof logLayouts[number]

export function savedLogLayout(): LogLayout {
  const value = Number(localStorage.getItem('boetho.logLayout'))
  return logLayouts.find((count) => count === value) ?? 1
}

export const workspaceSelectionKey = 'boetho.workspace'

export function savedWorkspaceId(workspaces: Workspace[], storage: Storage = localStorage): number | undefined {
  const ids = new Set(workspaces.map(({ id }) => id))
  const current = Number(storage.getItem(workspaceSelectionKey))
  if (ids.has(current)) return current

  const legacy = new Set<number>()
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (!key || !/^boetho\.workspace\.\d+$/.test(key)) continue
    const id = Number(storage.getItem(key))
    if (ids.has(id)) legacy.add(id)
    if (legacy.size > 1) return undefined
  }
  return legacy.values().next().value
}

export function working(status?: ProcessStatus) {
  return status?.status === 'running' || status?.status === 'starting'
}

// Electron resolves aliases and coordinates the entire selection, including
// services without ports. Keep results aligned with the original rows.
export async function startServices(targets: Application[], root: string, desktop: Pick<Desktop, 'startBatch'>) {
  const errors = await desktop.startBatch(targets.map(app => app.id), root)
  return errors.map((message): PromiseSettledResult<void> => message
    ? { status: 'rejected', reason: new Error(message) }
    : { status: 'fulfilled', value: undefined })
}

export const stateLabels = {
  starting: 'Starting', running: 'Running', stopped: 'Stopped', failed: 'Failed', conflict: 'Conflict',
}

const reasonLabels = {
  duplicate: 'Duplicate', 'missing-tool': 'Tool missing', 'port-in-use': 'Port in use', reserved: 'Reserved',
  'port-mismatch': 'Check port', slow: 'Still starting', 'early-exit': 'Exited early',
  migrating: 'Migrating', migration: 'Migration failed',
}

export function serviceLabel(state?: ProcessStatus) {
  if (state?.reason) return reasonLabels[state.reason]
  return stateLabels[state?.status ?? 'stopped']
}

export function servicePort(configured: number | null, state?: ProcessStatus) {
  return configured ?? (working(state) ? state?.port ?? null : null)
}

export function serviceDetail(state?: ProcessStatus, configured?: number | null) {
  if (state?.message) return state.message
  if (state?.reason === 'migrating') return 'Running migrations…'
  if (state?.reason === 'migration') return 'Check the database for partial changes before retrying.'
  if (state?.status === 'running' && state.port === null) return 'Process running. No port configured.'
  if (configured === null && state?.port && working(state)) {
    return `Using port ${state.port} for this run. Stop the service to review and save its port.`
  }
}

function commandPort(command: string, nextDev: boolean) {
  return /^(php artisan (?:serve|reverb:start) --host=127\.0\.0\.1 --port=)(\d+)$/.exec(command)
    ?? /^((?:npm run (?:dev|start) --|(?:pnpm|yarn|bun) run (?:dev|start)) --port )(\d+)( --strictPort)$/.exec(command)
    ?? (nextDev ? /^(.*\s(?:--port|-p)(?:=|\s+)["']?)(\d+)(["']?(?:\s.*)?)$/.exec(command) : null)
}

export function commandWithPort(command: string, previous: number | null, next: number | null, nextDev = false) {
  const matched = commandPort(command, nextDev)
  if (!matched || previous !== Number(matched[2]) || next === null || !Number.isInteger(next) || next < 1 || next > 65535) return command
  return matched[1] + next + (matched[3] ?? '')
}

export function sameDiscovery(application: ApplicationFields & { id?: number }, discovered: ApplicationFields & {
  nextPortSource?: string; savedNext?: { id: number }
}) {
  if (discovered.savedNext?.id === application.id && application.id !== undefined) return true
  if (application.path !== discovered.path) return false
  return application.command === discovered.command
    || commandWithPort(application.command, application.port, discovered.port, Boolean(discovered.nextPortSource)) === discovered.command
}
