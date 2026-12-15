import type { ApplicationFields, ProcessStatus, Workspace } from './model'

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

function commandPort(command: string) {
  return /^(php artisan (?:serve|reverb:start) --host=127\.0\.0\.1 --port=)(\d+)$/.exec(command)
    ?? /^((?:npm run (?:dev|start) --|(?:pnpm|yarn|bun) run (?:dev|start)) --port )(\d+)( --strictPort)$/.exec(command)
}

export function commandWithPort(command: string, previous: number | null, next: number | null) {
  const matched = commandPort(command)
  if (!matched || previous !== Number(matched[2]) || next === null || !Number.isInteger(next) || next < 1 || next > 65535) return command
  return matched[1] + next + (matched[3] ?? '')
}

export function sameDiscovery(application: ApplicationFields, discovered: ApplicationFields) {
  if (application.path !== discovered.path) return false
  return application.command === discovered.command
    || commandWithPort(application.command, application.port, discovered.port) === discovered.command
}
