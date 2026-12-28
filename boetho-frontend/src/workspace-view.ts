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

// Give a reviewed service the first chance to claim its folder ahead of any
// older portless copy. Start resolves at spawn; never wait for TCP readiness.
export async function startServices(targets: Application[], root: string, desktop: Pick<Desktop, 'start' | 'validateProject'>) {
  const start = (app: Application) => desktop.start(app, root)
  const configuredCount = targets.filter(app => app.port !== null).length
  if (!configuredCount || configuredCount === targets.length) return Promise.allSettled(targets.map(start))

  // Old catalog entries may use aliases. Ask Electron once per distinct path.
  // Launch still validates the registered folder and reports any access error.
  const paths = new Set(targets.map(app => app.path))
  const folders = new Map<string, string>()
  await Promise.all([...paths].map(async path => {
    folders.set(path, await desktop.validateProject(root, path).catch(() => path))
  }))
  const byFolder = new Map<string, Promise<void>[]>()
  const configured = targets.map(app => {
    if (app.port === null) return
    const request = start(app)
    const folder = folders.get(app.path)!
    const group = byFolder.get(folder) ?? []
    group.push(request)
    byFolder.set(folder, group)
    return request
  })
  return Promise.allSettled(targets.map(async (app, index) => {
    if (configured[index]) return configured[index]
    const group = byFolder.get(folders.get(app.path)!)
    if (group) await Promise.allSettled(group)
    return start(app)
  }))
}

export const stateLabels = {
  starting: 'Starting', running: 'Running', stopped: 'Stopped', failed: 'Failed', conflict: 'Conflict',
}

const reasonLabels = {
  duplicate: 'Duplicate', 'missing-tool': 'Tool missing', 'port-in-use': 'Port in use', reserved: 'Reserved',
  'port-mismatch': 'Check port', slow: 'Still starting', 'early-exit': 'Exited early',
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
