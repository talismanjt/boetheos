const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const path = require('node:path')
const skipped = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor', 'release'])
const maxDirectories = 1200
const maxDepth = 8
const maxConfigBytes = 1024 * 1024
const maxPortAttempts = 64

async function inside(workspacePath, projectPath) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) {
    throw new Error('Enter the project’s absolute folder path.')
  }
  const root = await fs.realpath(workspacePath)
  const project = await fs.realpath(projectPath).catch((error) => {
    throw new Error('Boetheos could not access that project folder.', { cause: error })
  })
  const relative = path.relative(root, project)
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Choose a project inside the selected workspace.')
  }
  if (!(await fs.stat(project)).isDirectory()) throw new Error('The project folder is unavailable.')
  return project
}

async function readConfig(folder, filename) {
  const location = path.join(folder, filename)
  const hint = filename === '.env'
  const limit = hint ? 256 * 1024 : maxConfigBytes
  const regular = (info) => info.isFile() && (!hint || info.nlink === 1n) && info.size <= limit
  let handle
  try {
    const before = await fs.lstat(location, { bigint: true })
    if (!regular(before)) return null
    handle = await fs.open(location, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const info = await handle.stat({ bigint: true })
    if (!regular(info) || info.dev !== before.dev || info.ino !== before.ino) return null
    const buffer = Buffer.alloc(Number(info.size) + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null)
      if (!bytesRead) break
      length += bytesRead
    }
    const current = await fs.lstat(location, { bigint: true })
    if (!regular(current) || current.dev !== info.dev || current.ino !== info.ino ||
        current.ctimeNs !== info.ctimeNs || current.mtimeNs !== info.mtimeNs || BigInt(length) !== current.size) return null
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length))
    return text.includes('\0') ? null : text
  } catch {
    return null
  } finally {
    await handle?.close()
  }
}

async function readManifest(folder, filename) {
  try {
    return JSON.parse(await readConfig(folder, filename))
  } catch {
    return null
  }
}

async function preferredManager(folder, manifest) {
  const manager = /^((?:npm|pnpm|yarn|bun))@/.exec(manifest.packageManager ?? '')?.[1]
  if (manager) return manager
  for (const [file, candidate] of [
    ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lock', 'bun'], ['bun.lockb', 'bun'],
  ]) {
    try {
      await fs.access(path.join(folder, file))
      return candidate
    } catch {
      // Check the next lockfile if this one is absent.
    }
  }
  return 'npm'
}

function projectName(folder, manifestName, role) {
  const folderName = path.basename(folder)
  const packageName = typeof manifestName === 'string' ? manifestName.split('/').at(-1) : ''
  const generic = /^(?:app|backend|frontend|laravel|server|client|api|web)$/i
  const source = packageName && !generic.test(packageName) ? packageName : folderName
  const label = source
    .replace(/front[-_]end/gi, 'frontend')
    .replace(/back[-_]end/gi, 'backend')
    .replace(/[-_]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    .slice(0, 200)
  return new RegExp(`\\b${role}\\b`, 'i').test(label) ? label : `${label} · ${role}`
}

async function reverbPort(folder) {
  const text = await readConfig(folder, '.env')
  const hints = text?.split(/\r?\n/).filter(line => /^\s*(?:export\s+)?REVERB_SERVER_PORT\s*=/.test(line))
  if (hints?.length !== 1) return 8080
  const port = Number(hints[0].match(/^\s*REVERB_SERVER_PORT\s*=\s*(['"]?)(\d{1,5})\1\s*(?:#.*)?$/)?.[2])
  return validPort(port) ? port : 8080
}

function validPort(port) {
  return Number.isInteger(port) && port > 0 && port <= 65535
}

// Only interpret literal, single-project Next CLI invocations. Wrappers, shell
// expressions and positional project directories keep their custom behavior.
function nextOptions(args) {
  let port = null
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]
    if (/^--(?:turbo|turbopack|webpack|experimental-https|disable-source-maps)$/.test(flag)) continue
    const option = /^(--port|-p|--hostname|-H)(?:=(.+))?$/.exec(flag)
    if (!option) return null
    const value = option[2] ?? args[++i]
    if (!value) return null
    if (option[1] === '--hostname' || option[1] === '-H') {
      if (!/^[a-zA-Z0-9.:_-]+$/.test(value)) return null
    } else {
      const literal = /^(["']?)(\d{1,5})\1$/.exec(value)
      if (port !== null || !literal || !validPort(Number(literal[2]))) return null
      port = Number(literal[2])
    }
  }
  return { port }
}

async function nextDevelopment(folder, command, requestedPort, manifest) {
  if (typeof command !== 'string' || command.length > 4096 || /[\r\n]/.test(command)) return null
  command = command.trim()
  const [manager, ...args] = command.split(/[ \t]+/)
  let script = command
  let forwarded = []
  if (manager !== 'next') {
    if (!['npm', 'pnpm', 'yarn', 'bun'].includes(manager)) return null
    const run = args[0] === 'run'
    if (run) args.shift()
    const name = args.shift()
    if (!name || !/^[\w][\w:.-]*$/.test(name) || (!run && !['dev', 'start'].includes(name))) return null
    if (manager === 'npm' && ((!run && name !== 'start') || (args.length && args.shift() !== '--'))) return null
    const pkg = manifest ?? await readManifest(folder, 'package.json')
    script = pkg?.scripts?.[name]
    if (typeof script !== 'string' || script.length > 4096 || /[\r\n]/.test(script)) return null
    forwarded = args
  }
  const [bin, action, ...flags] = script.trim().split(/[ \t]+/)
  if (bin !== 'next' || action !== 'dev') return null
  const base = nextOptions(flags)
  const extra = nextOptions(forwarded)
  if (!base || !extra || (base.port && extra.port)) return null
  if (base.port || extra.port) {
    return { command, port: base.port ?? extra.port, source: base.port && manager !== 'next' ? 'script' : 'command' }
  }
  const port = validPort(requestedPort) ? requestedPort : 3000
  const separator = manager === 'npm' && !command.split(/\s+/).includes('--') ? ' --' : ''
  return { command: `${command}${separator} --port ${port}`, port, source: 'suggested' }
}

async function savedNextServers(workspaces, editingId) {
  const saved = new Map()
  for (const workspace of workspaces) {
    for (const app of workspace.applications) {
      if (app.id === editingId || !/^\s*(?:next|npm|pnpm|yarn|bun)\s/.test(app.command)) continue
      const folder = await inside(workspace.path, app.path).catch(() => null)
      // An older catalog can contain several portless rows for one project.
      // Prefer the reviewed entry when there is one.
      const previous = saved.get(folder)
      if (!folder || (previous && (previous.port != null || app.port == null))) continue
      if (await nextDevelopment(folder, app.command)) {
        saved.set(folder, { id: app.id, name: app.name, command: app.command, port: app.port, workspace: workspace.name })
      }
    }
  }
  return saved
}

// Recognize a single Vite development invocation, not a wrapper, preview,
// positional project directory or shell expression. --host has an optional value.
function viteOptions(script) {
  if (typeof script !== 'string' || script.length > 4096 || /[\r\n]/.test(script)) return null
  const [bin, ...args] = script.trim().split(/[ \t]+/)
  if (bin !== 'vite') return null
  if (['dev', 'serve'].includes(args[0])) args.shift()
  let port = null
  let strict = false
  for (let i = 0; i < args.length; i++) {
    const option = /^--([\w-]+)(?:=(.+))?$/.exec(args[i])
    if (!option) return null
    const [, flag, value] = option
    if (flag === 'host') {
      if (value === undefined && (args[i + 1] === undefined || args[i + 1].startsWith('--'))) continue
      if (!/^(["']?)[\w.:-]+\1$/.test(value ?? args[++i])) return null
    } else if (flag === 'port') {
      const literal = /^(["']?)(\d{1,5})\1$/.exec(value ?? args[++i])
      if (port !== null || !literal || !validPort(Number(literal[2]))) return null
      port = Number(literal[2])
    } else if (flag === 'strictPort') {
      if (value !== undefined && value !== 'true') return null
      strict = true
    } else if (flag === 'no-strictPort' || (value !== undefined && !/^[\w.-]+$/.test(value))) {
      return null
    }
  }
  return { port, strict }
}

// A previous scan could have saved just `npm run dev` for an explicit
// host or fixed port. Reuse that row, without rewriting its reviewed flags.
function viteBase({ command, port }) {
  const match = /^(npm|pnpm|yarn|bun) run (dev|start)(?:( --)?(?: --port (\d+))? --strictPort)?$/.exec(command)
  if (!match) return null
  const base = `${match[1]} run ${match[2]}`
  if (base !== command && (match[1] === 'npm') !== Boolean(match[3])) return null
  if (match[4] && Number(match[4]) !== port) return null
  return base
}

function savedViteServices(workspaces, root) {
  const saved = new Map()
  for (const app of workspaces.find(workspace => workspace.path === root)?.applications ?? []) {
    const base = viteBase(app)
    if (base) saved.set(`${app.path}\0${base}`, app)
  }
  return saved
}

// Recognize the exact bind flags emitted by discovery. Leave wrappers and
// arbitrary project commands under the user's control.
async function validateLaunchPort(folder, command, port) {
  const artisan = /^php artisan (?:serve|reverb:start) --host=127\.0\.0\.1 --port=(\d+)$/.exec(command)
  if (artisan) return Number(artisan[1]) === port
  const strict = /^(npm|pnpm|yarn|bun) run (dev|start)( --)?(?: --port (\d+))? --strictPort$/.exec(command)
  if (!strict || (strict[1] === 'npm') !== Boolean(strict[3])) return true
  const manifest = await readManifest(folder, 'package.json')
  const vite = viteOptions(manifest?.scripts?.[strict[2]])
  return !!vite && validPort(port) && (strict[4] ? !vite.port && Number(strict[4]) === port : vite.port === port)
}

// Called inside the desktop write queue, using a fresh catalog snapshot. Do
// not turn a partial PATCH into a full overwrite or rewrite old services.
async function prepareApplications(workspaces, root, applications, { editingId, importing = false } = {}) {
  const original = editingId && workspaces.filter(w => w.path === root)
    .flatMap(w => w.applications).find(app => app.id === editingId)
  const accepted = []
  const savedVite = importing && savedViteServices(workspaces, root)
  let saved
  for (const fields of applications) {
    const app = { ...original, ...fields }
    const folder = await inside(root, app.path)
    const next = await nextDevelopment(folder, app.command, app.port)
    if (next) {
      saved ??= await savedNextServers(workspaces, editingId)
      const existing = saved.get(folder)
      if (existing) {
        if (importing) continue
        // Let the user repair one existing server in place when all other
        // copies are portless. Never convert a worker or move a server here.
        const inPlace = existing.port == null && original &&
          (await inside(root, original.path).catch(() => null)) === folder && await nextDevelopment(folder, original.command)
        if (!inPlace) {
          throw new Error(`Next.js is already saved as “${existing.name}” in ${existing.workspace}. Edit that service instead.`)
        }
      }
      const unchanged = original && original.path === folder && original.command === app.command && original.port === app.port
      if (!unchanged && (app.port !== next.port || next.source === 'suggested')) {
        throw new Error(`Review the Next.js startup command and expected port ${next.port} before saving.`)
      }
      saved.set(folder, app)
    } else if (importing && savedVite.size) {
      const base = viteBase(app)
      if (base && savedVite.has(`${folder}\0${base}`)) {
        const manifest = await readManifest(folder, 'package.json')
        if (viteOptions(manifest?.scripts?.[base.split(' ')[2]])) continue
      }
    }
    accepted.push('path' in fields ? { ...fields, path: folder } : fields)
  }
  return accepted
}

function nodeRole(folder, manifest, script) {
  if (/^(?:vite|next|nuxt|astro|react-scripts)\b/.test(script)) return 'Frontend'
  const name = `${path.basename(folder)} ${typeof manifest.name === 'string' ? manifest.name : ''}`
  if (/\b(?:back[-_]?end|server|api)\b/i.test(name)) return 'Backend'
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies }
  if (['express', 'fastify', '@nestjs/core', 'koa', '@hapi/hapi'].some((dependency) => dependencies[dependency])) {
    return 'Backend'
  }
  return 'Frontend'
}

// Read the same bounded inputs at scan and at import. Never trust kind, default
// or other renderer metadata to decide which commands can be regenerated.
async function projectCandidates(folder, hasArtisan, requestedPort) {
  const candidates = []
  const composer = hasArtisan ? await readManifest(folder, 'composer.json') : null
  if (typeof composer?.require?.['laravel/framework'] === 'string') {
    const name = projectName(folder, composer.name, 'Backend')
    candidates.push({
      application: { name, path: folder, portKind: 'laravel', defaultPort: 8000 },
      commandFor: (port) => `php artisan serve --host=127.0.0.1 --port=${port}`,
    })
    if (composer.require['laravel/reverb'] || composer['require-dev']?.['laravel/reverb'] ||
        await fs.stat(path.join(folder, 'config/reverb.php')).then((file) => file.isFile(), () => false)) {
      candidates.push({
        // Only scan needs a hint. Import checks the reviewed explicit bind flag.
        application: { name: `${name} · Reverb`, path: folder, portKind: 'reverb',
          ...(requestedPort === undefined && { defaultPort: await reverbPort(folder) }) },
        commandFor: (port) => `php artisan reverb:start --host=127.0.0.1 --port=${port}`,
      })
    }
    const composerScripts = Object.values(composer.scripts ?? {}).flat()
    const queue = composerScripts.some((script) => typeof script === 'string' && /\bqueue:listen\b/.test(script))
      ? 'queue:listen' : 'queue:work'
    candidates.push({
      application: {
        name: `${name} · Queue Worker`, path: folder, command: `php artisan ${queue} --no-interaction`, port: null,
      },
    })
  }

  const manifest = await readManifest(folder, 'package.json')
  const scripts = ['dev', 'start'].filter((script) => typeof manifest?.scripts?.[script] === 'string')
  if (scripts.length) {
    const manager = await preferredManager(folder, manifest)
    const command = `${manager} run ${scripts[0]}`
    const script = manifest.scripts[scripts[0]].trim()
    const next = await nextDevelopment(folder, command, requestedPort, manifest)
    const declared = script.match(/(?:^|\s)--port(?:=|\s+)['"]?(\d+)['"]?(?=\s|$)/)
    const short = /^(?:next|vite)\b/.test(script) && script.match(/(?:^|\s)-p(?:=|\s+)['"]?(\d+)['"]?(?=\s|$)/)
    const declaredPort = Number((declared || short)?.[1])
    const vite = viteOptions(manifest.scripts[scripts[0]])
    const forward = `${command}${manager === 'npm' ? ' --' : ''}`
    const application = {
      name: projectName(folder, manifest.name, nodeRole(folder, manifest, script)),
      path: folder, command: next?.command ?? command, scripts,
      port: next?.port ?? vite?.port ?? (validPort(declaredPort) ? declaredPort : null),
    }
    if (next) application.nextPortSource = next.source
    if (application.port != null) {
      application.portKind = next?.source === 'suggested' ? 'next' : 'fixed'
      application.defaultPort = next?.source === 'suggested' ? 3000 : application.port
    }
    if (vite?.port) {
      if (!vite.strict) application.command = `${forward} --strictPort`
      candidates.push({ application, viteBase: command })
    } else if (vite) {
      candidates.push({
        application: { ...application, portKind: 'vite', defaultPort: 5173 },
        commandFor: (port) => `${forward} --port ${port} --strictPort`,
        viteBase: command,
      })
    } else {
      candidates.push({ application })
    }
  }
  return candidates
}

async function assertImportCommand(root, app) {
  const folder = await inside(root, app.path)
  if (folder !== app.path) throw new Error('A project folder moved. Scan the workspace again.')
  const hasArtisan = await fs.lstat(path.join(folder, 'artisan')).then(file => file.isFile(), () => false)
  const candidates = await projectCandidates(folder, hasArtisan, app.port ?? null)
  const matches = candidates.some(({ application, commandFor }) => commandFor
    ? validPort(app.port) && commandFor(app.port) === app.command
    : application.port === (app.port ?? null) && application.command === app.command)
  if (!matches) throw new Error(`Review the startup command and port for “${app.name}”. Scan the workspace again.`)
}

async function assignPorts(candidates, reservedPorts, portIsBusy) {
  const used = new Set(reservedPorts)
  const busy = new Set()
  for (const { application, savedVite } of candidates) {
    if (savedVite && application.port != null) used.add(application.port)
  }

  async function unavailable(port) {
    if (used.has(port)) return `Port ${port} is reserved or assigned to another service.`
    if (busy.has(port) || await portIsBusy(port)) {
      busy.add(port)
      return `Port ${port} could not be verified as free. It may be reserved or already listening on this machine.`
    }
  }

  for (const { application, commandFor, savedVite } of candidates) {
    if (commandFor || savedVite || application.port == null) continue
    // The catalog already reserves the saved port. Its scan suggestion is
    // disabled and must not claim a second, unused port from a sibling.
    if (application.savedNext?.port != null) continue
    const conflict = await unavailable(application.port)
    if (conflict) application.conflict = conflict
    else used.add(application.port)
  }

  for (const { application, commandFor } of candidates) {
    if (!commandFor) continue
    const autoPort = application.defaultPort
    let port = autoPort
    let assigned = false
    for (let attempt = 0; attempt < maxPortAttempts; attempt++) {
      if (!await unavailable(port)) {
        used.add(port)
        assigned = true
        break
      }
      port = port === 65535 ? 1024 : port + 1
    }
    if (!assigned) {
      application.conflict = `No free port was found near ${autoPort}. Configure this service manually.`
      port = autoPort
    }
    application.port = port
    application.command = commandFor(port)
  }

  return candidates.map(({ application }) => application)
}

async function discover(workspacePath, { reservedPorts = [], portIsBusy = async () => false, workspaces = [] } = {}) {
  const root = await fs.realpath(workspacePath)
  const applications = []
  const environment = []
  const savedVite = savedViteServices(workspaces, root)
  let saved
  const pending = [{ folder: root, depth: 0 }]
  let unreadable = 0
  let checked = 0
  let skippedDepth = false
  while (pending.length && checked < maxDirectories) {
    const { folder, depth } = pending.shift()
    checked++
    let entries
    try {
      if (await inside(root, folder) !== folder) throw new Error('The scan folder moved.')
      entries = await fs.readdir(folder, { withFileTypes: true })
    } catch (error) {
      if (folder === root) throw new Error('Boetheos could not read this folder.', { cause: error })
      unreadable++
      continue
    }
    const hasArtisan = entries.some((entry) => entry.isFile() && entry.name === 'artisan')
    const candidates = await projectCandidates(folder, hasArtisan)
    if (folder === root || candidates.length) {
      const file = entries.find(entry => entry.name === '.env') ?? entries.find(entry => entry.name === '.env.example')
      environment.push({ folder, hint: !file ? 'No .env or example' :
        file.isFile() ? `${file.name} found` : `${file.name} requires manual review` })
    }
    for (const candidate of candidates) {
      if (candidate.application.nextPortSource) {
        saved ??= await savedNextServers(workspaces)
        candidate.application.savedNext = saved.get(folder)
      }
      const previous = candidate.viteBase && savedVite.get(`${folder}\0${candidate.viteBase}`)
      if (previous) {
        const application = { ...candidate.application, command: previous.command, port: previous.port }
        applications.push({ application, savedVite: true })
        continue
      }
      applications.push(candidate)
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || skipped.has(entry.name)) continue
      if (depth >= maxDepth) {
        skippedDepth = true
        continue
      }
      if (pending.length + checked >= maxDirectories) {
        skippedDepth = true
        continue
      }
      pending.push({ folder: path.join(folder, entry.name), depth: depth + 1 })
    }
  }
  return {
    name: path.basename(root) || root,
    path: root,
    environment,
    applications: await assignPorts(applications.sort((a, b) =>
      a.application.path.localeCompare(b.application.path)), reservedPorts, portIsBusy),
    ...(unreadable || skippedDepth ? {
      warning: [unreadable && `${unreadable} unreadable folder(s) skipped.`,
        skippedDepth && 'The scan reached its depth or folder limit.'].filter(Boolean).join(' '),
    } : {}),
  }
}

module.exports = { inside, discover, nextDevelopment, validateLaunchPort, prepareApplications, assertImportCommand, validPort }
