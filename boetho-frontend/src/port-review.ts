import type { Desktop, Discovery } from './model'
import type { PortChoice } from './workbench-model'

type Service = Discovery['applications'][number]
export const importLimit = 2000

export function validPort(port?: number | null): port is number {
  return port != null && Number.isInteger(port) && port > 0 && port <= 65535
}

export function nearbyPorts(port: number, original?: number, typed?: number) {
  const ports = new Set([typed, port, original].filter(validPort))
  for (let offset = 1; offset <= 4; offset++) {
    const candidate = port + offset
    ports.add(candidate <= 65535 ? candidate : port - offset)
  }
  return [...ports]
}

// Only a scanner-issued command can opt into this rewrite. Never infer the
// meaning of a port flag in a saved service, wrapper or user-edited command.
export function scanCommand(service: Service, port: number) {
  if (!validPort(port) || !validPort(service.port) || service.nextPortSource === 'script') return
  const { command, portKind } = service
  if (portKind === 'laravel' || portKind === 'reverb') {
    const action = portKind === 'laravel' ? 'serve' : 'reverb:start'
    if (command !== `php artisan ${action} --host=127.0.0.1 --port=${service.port}`) return
  } else if (portKind === 'vite' || portKind === 'next') {
    const match = /^(?:npm run (?:dev|start) --|(?:pnpm|yarn|bun) run (?:dev|start)) --port[ =](\d+)( --strictPort)?$/.exec(command)
    if (!match || Number(match[1]) !== service.port || Boolean(match[2]) !== (portKind === 'vite')) return
  } else return
  return command.replace(/\d+(?=(?: --strictPort)?$)/, String(port))
}

// A scan can return many services. Deduplicate their declared/suggested ports
// and run just one bounded IPC batch at a time, stopping on cancellation.
export async function checkPorts(review: Desktop['reviewPorts'], root: string, ports: number[],
  selected: number[], excludeId?: number, signal?: AbortSignal) {
  const unique = [...new Set(ports.filter(validPort))]
  const choices = new Map<number, PortChoice>()
  for (let i = 0; i < unique.length && !signal?.aborted; i += 12) {
    const batch = unique.slice(i, i + 12)
    const result = await review(root, batch, selected, excludeId).catch(() => [])
    for (const port of batch) {
      choices.set(port, result.find(choice => choice.port === port) ?? { port, state: 'unknown' })
    }
  }
  return choices
}

export function selectAvailable(rows: { port: number | null; saved: boolean; conflict?: string }[],
  choices: Map<number, PortChoice>, current = new Set<number>()) {
  const selection = new Set(current)
  const used = new Set([...selection].map(index => rows[index].port))
  for (const [index, row] of rows.entries()) {
    if (selection.size >= importLimit) break
    if (row.saved || (row.port === null ? row.conflict : used.has(row.port) || choices.get(row.port)?.state !== 'free')) continue
    selection.add(index)
    used.add(row.port)
  }
  return selection
}

export function portStatus(choice: PortChoice) {
  const labels = {
    free: 'Available', selected: 'Selected here', assigned: 'Assigned',
    reserved: 'Reserved', busy: 'Listening externally', unknown: 'Couldn’t verify',
  }
  return choice.owner ? `${labels[choice.state]}: ${choice.owner}` : labels[choice.state]
}
