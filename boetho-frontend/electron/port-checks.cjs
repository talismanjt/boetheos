const net = require('node:net')
const { assertImportCommand, validPort } = require('./workspaces.cjs')

const maxCandidates = 12
const maxApplications = 2000

// A refused connection alone does not establish that the service can bind.
// Never treat timeout, missing permissions or a missing address family as free.
async function checkLoopback(host, port) {
  const listener = await new Promise((resolve) => {
    const socket = new net.Socket()
    function finish(state) {
      socket.destroy()
      resolve(state)
    }
    socket.once('error', error => finish(error.code === 'ECONNREFUSED' ? 'refused' : 'unknown'))
    socket.setTimeout(350, () => finish('unknown'))
    socket.connect(port, host, () => finish('busy'))
  })
  if (listener !== 'refused') return listener

  return new Promise((resolve) => {
    const server = net.createServer(socket => socket.destroy())
    server.once('error', error => resolve(error.code === 'EADDRINUSE' ? 'busy' : 'unknown'))
    server.listen({ host, port, exclusive: true, ipv6Only: host === '::1' }, () => {
      server.close(error => resolve(error ? 'unknown' : 'free'))
    })
  })
}

async function checkPort(port) {
  if (!validPort(port)) return 'unknown'
  const states = await Promise.all(['127.0.0.1', '::1'].map(host =>
    checkLoopback(host, port).catch(() => 'unknown')))
  if (states.includes('busy')) return 'busy'
  return states.every(state => state === 'free') ? 'free' : 'unknown'
}

function validatePorts(ports, max) {
  if (!Array.isArray(ports) || ports.length > max) throw new Error(`Choose at most ${max} ports.`)
  for (const port of ports) {
    if (!validPort(port)) throw new Error('Choose a port between 1 and 65535.')
  }
}

async function reviewPorts({ workspaces = [], reserved = () => false, ports, selected = [], excludeId }) {
  validatePorts(ports, maxCandidates)
  validatePorts(selected, maxApplications)
  const assigned = new Map()
  for (const workspace of workspaces) {
    for (const app of workspace.applications) {
      if (app.port != null && (excludeId == null || app.id !== excludeId)) {
        assigned.set(app.port, `${workspace.name} · ${app.name}`)
      }
    }
  }
  const choices = new Set(selected)
  const checks = new Map()
  return Promise.all(ports.map(async port => {
    if (choices.has(port)) return { port, state: 'selected' }
    if (assigned.has(port)) return { port, state: 'assigned', owner: assigned.get(port) }
    if (reserved(port)) return { port, state: 'reserved' }
    if (!checks.has(port)) checks.set(port, checkPort(port))
    const state = await checks.get(port)
    return { port, state: reserved(port) ? 'reserved' : state }
  }))
}

// Mirror WorkspacesController::discoveryCommand: a rescan can suggest
// another port, but the catalog will keep the original row unchanged.
function identities({ path, command, port }) {
  const keys = [JSON.stringify([path, command])]
  const generated = /^(php artisan (?:serve|reverb:start) --host=127\.0\.0\.1 --port=)(\d+)$/.exec(command)
    ?? /^((?:npm run (?:dev|start) --|(?:pnpm|yarn|bun) run (?:dev|start)) --port )(\d+)( --strictPort)$/.exec(command)
  if (generated && Number(generated[2]) === port) {
    keys.push(JSON.stringify([path, `${generated[1]}{port}${generated[3] ?? ''}`]))
  }
  return keys
}

// Called after prepareApplications(..., { importing: true }), which handles
// canonical paths and Next.js deduplication across overlapping workspaces.
async function assertImportPorts({ workspaces = [], reserved, applications, root }) {
  if (!Array.isArray(applications) || applications.length > maxApplications) {
    throw new Error('Import at most 2,000 services at a time.')
  }
  const existing = workspaces.find(workspace => workspace.path === root)
  const seen = new Set(existing?.applications.flatMap(identities))
  const byPort = new Map()
  for (const app of applications) {
    const keys = identities(app)
    if (keys.some(key => seen.has(key))) continue
    for (const key of keys) seen.add(key)
    if (app.port != null && !validPort(app.port)) throw new Error('Choose a port between 1 and 65535.')
    await assertImportCommand(root, app)
    if (app.port == null) continue
    if (byPort.has(app.port)) {
      throw new Error(`Port ${app.port} is selected for both “${byPort.get(app.port)}” and “${app.name}”.`)
    }
    byPort.set(app.port, app.name)
  }
  const pending = [...byPort.keys()]
  for (let index = 0; index < pending.length; index += maxCandidates) {
    const ports = pending.slice(index, index + maxCandidates)
    const results = await reviewPorts({ workspaces, reserved, ports })
    for (const { port, state, owner } of results) {
      if (state === 'free') continue
      const reason = { assigned: `is assigned to ${owner}`, reserved: 'is reserved', busy: 'is in use', unknown: 'could not be verified' }
      throw new Error(`Port ${port} for “${byPort.get(port)}” ${reason[state]}. Review the port before saving.`)
    }
  }
}

module.exports = { checkPort, reviewPorts, assertImportPorts }
