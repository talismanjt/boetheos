import type { ApplicationFields, ProcessStatus } from './model'

export const logLayouts = [1, 2, 4, 6] as const
export type LogLayout = typeof logLayouts[number]

export function savedLogLayout(): LogLayout {
  const value = Number(localStorage.getItem('boetho.logLayout'))
  return logLayouts.find((count) => count === value) ?? 1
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
  return application.name === discovered.name
    || commandWithPort(application.command, application.port, discovered.port) === discovered.command
}
