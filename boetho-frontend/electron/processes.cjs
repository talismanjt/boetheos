const { execFile, spawn } = require('node:child_process')
const { access, lstat, open, stat } = require('node:fs/promises')
const { constants } = require('node:fs')
const { createHash } = require('node:crypto')
const { createConnection } = require('node:net')
const { createInterface } = require('node:readline')
const { setTimeout: delay } = require('node:timers/promises')
const { homedir, userInfo } = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')
const { inside, nextDevelopment, validateLaunchPort } = require('./workspaces.cjs')
const { checkPort } = require('./port-checks.cjs')

const maxLogs = 500
const activeStates = new Set(['starting', 'running', 'stopping'])
const windows = process.platform === 'win32'
const exec = promisify(execFile)
const shellPath = [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']
  .filter(Boolean).join(':')
// Finder launches don't inherit the terminal's PATH. Prefer the user's shell
// and existing tools before the standard macOS standalone pnpm directories.
const pnpmPaths = process.platform === 'darwin'
  ? [path.join(homedir(), 'Library/pnpm'), path.join(homedir(), 'Library/pnpm/bin')]
  : []
let resolvedPath

function developerPath(shell) {
  resolvedPath ??= new Promise((resolve) => {
    execFile(shell, ['-lic', 'printf "\\nBOETHO_PATH=%s\\n" "$PATH"'], {
      env: { ...process.env, PATH: shellPath },
      timeout: 4_000,
      maxBuffer: 128 * 1024,
    }, (error, stdout) => {
      const discovered = !error && /^BOETHO_PATH=(.+)$/m.exec(stdout)?.[1]
      // Share concurrent lookups, but let a later start retry a failed probe.
      if (!discovered) resolvedPath = undefined
      const directories = [...(discovered || shellPath).split(':'), ...pnpmPaths]
      resolve([...new Set(directories.filter(Boolean))].join(':'))
    })
  })
  return resolvedPath
}

// Check only literal launchers. Never evaluate a saved command or run a
// project's scripts to find out whether a package manager is available.
async function hasLauncher(name, env, cwd) {
  const search = windows ? env.Path ?? env.PATH : env.PATH
  const directories = (search ?? '').split(path.delimiter)
  const extensions = windows ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';') : ['']
  if (windows && !env.NoDefaultCurrentDirectoryInExePath) directories.unshift(cwd)
  for (const dir of directories) {
    for (const extension of extensions) {
      const file = path.resolve(cwd, windows ? dir.replace(/^"|"$/g, '') : dir, name + extension)
      try {
        if (!(await stat(file)).isFile()) continue
        await access(file, constants.X_OK)
        return true
      } catch {
        // Continue through the same PATH the child receives.
      }
    }
  }
  return false
}

async function launchEnvironment(shell, cwd, command, executable) {
  const cached = resolvedPath
  const env = { ...process.env, ...(!windows && { PATH: await developerPath(shell) }), ...executable?.env }
  const launcher = !executable && !/[;&|`$<>\r\n]/.test(command) &&
    /^(npm|pnpm|yarn|bun|php|composer|node|next)(?=\s|$)/.exec(command.trim())?.[1]
  if (!launcher || await hasLauncher(launcher, env, cwd)) return { env }
  if (!windows && cached && resolvedPath) {
    // Another concurrent launch may already have replaced the stale lookup.
    if (cached === resolvedPath) resolvedPath = undefined
    env.PATH = await developerPath(shell)
    if (await hasLauncher(launcher, env, cwd)) return { env }
  }
  return { missing: launcher }
}

function validatePort(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Set a port between 1 and 65535.')
  }
  return port
}

function probe(port, host) {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host })
    const settle = (open) => {
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(400)
    socket.once('connect', () => settle(true))
    socket.once('timeout', () => settle(false))
    socket.once('error', () => settle(false))
  })
}

/**
 * Finds all active process IDs (PIDs) listening on a given TCP port.
 * Only TCP listeners qualify; clients connected to this port must survive.
 * @param {number} port
 * @returns {Promise<number[]>}
 */
async function findProcessOnPort(port) {
  validatePort(port)
  const pids = new Set()

  try {
    if (windows) {
      const netstat = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'netstat.exe')
      const { stdout } = await exec(netstat, ['-ano'], { windowsHide: true, timeout: 3000 })
      const lines = stdout.split(/\r?\n/)
      const portRegex = new RegExp(`[:\\s]${port}\\s+.*LISTENING\\s+(\\d+)`, 'i')
      for (const line of lines) {
        const match = portRegex.exec(line.trim())
        if (match) {
          const pid = Number.parseInt(match[1], 10)
          if (Number.isSafeInteger(pid) && pid > 0) pids.add(pid)
        }
      }
    } else {
      const lsof = process.platform === 'darwin' ? '/usr/sbin/lsof' : 'lsof'
      const { stdout } = await exec(lsof, ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { timeout: 3000 })
      for (const rawPid of stdout.split(/\s+/)) {
        const pid = Number(rawPid)
        if (Number.isSafeInteger(pid) && pid > 0) pids.add(pid)
      }
    }
  } catch {
    // Missing tools, insufficient permissions and disappearing sockets all
    // leave ownership uncertain. Never act on partial output.
    return []
  }

  return Array.from(pids)
}

/**
 * Safely terminates a process by PID with protection against system processes.
 * @param {number} pid
 */
async function terminateProcessByPid(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) {
    throw new Error(`Refusing to terminate invalid or protected PID: ${pid}`)
  }

  if (windows) {
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe')
    await exec(taskkill, ['/pid', String(pid), '/f'], {
      windowsHide: true,
      timeout: 5000,
    })
  } else {
    try {
      process.kill(pid, 'SIGTERM')
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
  }
}

// A port may change hands while a confirmation dialog is open. Act on one
// confirmed listener only, and never escalate against a reused PID.
async function freePort(port, { confirm, eligible, inspect = findProcessOnPort, terminate = terminateProcessByPid }) {
  validatePort(port)
  const changed = 'The listener changed. Retry the service and check its port again.'
  if (!eligible()) throw new Error(changed)
  if (!(await portOpen(port))) return true
  const listeners = await inspect(port)
  if (listeners.length !== 1 || !eligible()) {
    throw new Error(`Could not identify a single listener on port ${port}. Stop it in its own application.`)
  }
  const [pid] = listeners
  if (await confirm(pid) !== true) return false
  const current = await inspect(port)
  if (current.length !== 1 || current[0] !== pid || !eligible()) throw new Error(changed)
  await terminate(pid)
  for (let attempt = 0; attempt < 10; attempt++) {
    await delay(100)
    if (!await portOpen(port)) return true
  }
  throw new Error(`Port ${port} is still in use. Stop the listener in its own application.`)
}

async function portOpen(port) {
  const results = await Promise.all([probe(port, '127.0.0.1'), probe(port, '::1')])
  return results.some(Boolean)
}

function writeLog(record, stream, message) {
  record.logs.push({ time: new Date().toISOString(), stream, message: message.slice(0, 8000) })
  if (record.logs.length > maxLogs) record.logs.shift()
}

function fail(record, message, reason) {
  record.status = 'failed'
  record.reason = reason
  record.message = message
  writeLog(record, 'system', message)
}

function conflict(record, reason, message, ownerId) {
  Object.assign(record, { status: 'conflict', reason, message, ownerId })
  writeLog(record, 'system', message)
}

function signalGroup(record, name) {
  if (!record.child?.pid) return
  try {
    process.kill(-record.child.pid, name)
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

async function waitForProcessClose(record) {
  await Promise.race([
    record.closed,
    delay(4_000, undefined, { ref: false }).then(() => {
      throw new Error('The service process tree is still closing.')
    }),
  ])
}

async function waitUntilReady(record, slowAfterMs) {
  const { port } = record
  if (port == null) {
    await delay(800)
    if (record.status === 'starting') record.status = 'running'
    return
  }
  const deadline = Date.now() + slowAfterMs
  while (record.status === 'starting') {
    if (await portOpen(port)) {
      if (record.status === 'starting') {
        record.status = 'running'
        record.reason = undefined
        record.message = undefined
        writeLog(record, 'system', `Listening on port ${port}.`)
      }
      return
    }
    if (record.status === 'starting' && !record.message && Date.now() >= deadline) {
      record.reason = 'slow'
      record.message = `Still waiting for port ${port}. Check the configured port and logs.`
      writeLog(record, 'system', record.message)
    }
    await delay(record.message ? 1200 : 350)
  }
}

// A reviewed command may indirectly run a different script after checkout.
// Keep only a digest, never the manifest, command arguments or environment.
async function launchFile(folder, filename) {
  const file = path.join(folder, filename)
  const info = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (!info) return null
  if (!info.isFile() || info.nlink !== 1 || info.size > 1024 * 1024) throw new Error('Unsafe launch file.')
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.nlink !== 1 || opened.ino !== info.ino || opened.dev !== info.dev) {
      throw new Error('Unsafe launch file.')
    }
    const bytes = Buffer.alloc(info.size + 1)
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
    const current = await handle.stat()
    if (bytesRead !== info.size || current.size !== info.size || current.mtimeMs !== info.mtimeMs) {
      throw new Error('Launch file changed.')
    }
    const content = bytes.subarray(0, bytesRead)
    if (filename.endsWith('.json')) JSON.parse(content.toString('utf8'))
    return createHash('sha256').update(content).digest('hex')
  } finally {
    await handle.close()
  }
}

async function launchFingerprint(folder, { command, port }) {
  const files = /^\s*(php|composer)\s/.test(command) ? ['composer.json', 'artisan']
    : /^\s*(node|next|npm|pnpm|yarn|bun)\s/.test(command) ? ['package.json']
      : ['package.json', 'composer.json', 'artisan']
  const inputs = await Promise.all(files.map(file => launchFile(folder, file)))
  return createHash('sha256').update(JSON.stringify([folder, command, port, inputs])).digest('hex')
}

function makeRunner({ slowAfterMs = 30_000, portCheck = checkPort } = {}) {
  const records = new Map()
  let generation = 0

  async function startProcess(app, workspacePath, executable, beforeSpawn) {
    const { id, command, port } = app
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Save the application before starting it.')
    if (typeof command !== 'string' || !command.trim() || command.length > 4096) {
      throw new Error('Enter a valid startup command.')
    }
    if (port != null) validatePort(port)
    const previous = records.get(id)
    if (activeStates.has(previous?.status)) return
    // A new run can reuse the ID of a previous, unrelated owner after an edit.
    for (const other of records.values()) {
      if (other.ownerId === id) clearIssue(other.id)
    }
    const claimedPort = port != null && !portOwner(port) ? port : null
    const record = { id, name: app.name, status: 'starting', port: claimedPort, logs: [], child: null, closed: null, generation: ++generation }
    if (beforeSpawn) record.controller = new AbortController()
    records.set(id, record)
    try {
      const cwd = await inside(workspacePath, app.path)
      const next = !executable && await nextDevelopment(cwd, command)
      if (!executable && !await validateLaunchPort(cwd, command, port) && record.status === 'starting') {
        return fail(record, 'The launch command or script no longer matches the expected port. Review the service.', 'port-mismatch')
      }
      if (record.status !== 'starting') return
      if (next) {
        // Claim the canonical folder synchronously, including while a previous
        // server is still starting or stopping. Workers never claim folders.
        const owner = Array.from(records.values()).find(item => item.nextFolder === cwd && activeStates.has(item.status))
        if (owner) {
          return conflict(record, 'duplicate', `Next.js is already active as “${owner.name ?? 'another service'}”.`, owner.id)
        }
        if (port != null && next.port !== port) {
          const expected = next.source === 'suggested' ? 'defaults to' : 'specifies'
          return fail(record, `Next.js ${expected} port ${next.port}. Edit the command or expected port to match.`, 'port-mismatch')
        }
        record.nextFolder = cwd
      }
      // A saved port takes priority over an inferred one. For late claims,
      // check the current owner after resolving the real project folder.
      const expectedPort = port ?? next?.port
      if (record.port === null && expectedPort != null) {
        const taken = portOwner(expectedPort)
        record.port = expectedPort
        if (taken) return conflict(record, 'reserved', `Port ${expectedPort} is reserved by “${taken.name ?? 'another Boetheos service'}”.`, taken.id)
      }
      const shell = windows ? (process.env.ComSpec || 'cmd.exe') : (process.env.SHELL || userInfo().shell || '/bin/sh')
      const { env, missing } = await launchEnvironment(shell, cwd, command, executable)
      if (record.status !== 'starting') return
      if (missing) return fail(record, `Boetheos couldn’t find ${missing}. Check its installation, then retry this service.`, 'missing-tool')
      const availability = record.port == null ? 'free' : await portCheck(record.port)
      if (record.status !== 'starting') return
      if (availability === 'busy') {
        return conflict(record, 'port-in-use', `Port ${record.port} is already in use. Stop its listener or review the expected port.`)
      }
      if (availability !== 'free') {
        return fail(record, `Could not verify that port ${record.port} is free. Check the port and retry.`)
      }
      // Recheck at spawn too: a queued launch can wait for backend/tool and
      // port probes. An unsafe manifest blocks auto-relaunch, not manual start.
      record.fingerprint = await launchFingerprint(cwd, { command, port }).catch(() => null)
      if (record.status !== 'starting') return
      if (previous?.restarting && (!record.fingerprint || record.fingerprint !== previous.fingerprint ||
          record.port !== previous.port || record.nextFolder !== previous.nextFolder)) {
        return fail(record, 'Launch settings changed during restart. Review the service before starting it.')
      }

      if (beforeSpawn) {
        const { signal } = record.controller
        const recheck = async () => {
          if (!record.fingerprint || await inside(workspacePath, app.path) !== cwd ||
              await launchFingerprint(cwd, app) !== record.fingerprint ||
              (record.port != null && await portCheck(record.port) !== 'free')) {
            throw new Error('The project or port changed. Review the service before starting it.')
          }
          signal.throwIfAborted()
        }
        try {
          signal.throwIfAborted()
          await beforeSpawn({ cwd, env, signal, recheck, progress(message) {
            record.message = message
            record.reason = 'migrating'
            writeLog(record, 'system', message)
          } })
          signal.throwIfAborted()
          record.message = record.reason = undefined
        } catch (error) {
          const message = signal.aborted && error.code !== 'MIGRATION_CLEANUP'
            ? 'Startup cancelled. Check for partially applied migrations before retrying.' : error.message
          return fail(record, message, 'migration')
        } finally {
          record.controller = undefined
        }
      }

      const shellArgs = windows ? ['/d', '/s', '/c', `"${command}"`] : ['-c', command]
      const child = spawn(executable?.file ?? shell, executable?.args ?? shellArgs, {
        cwd,
        env,
        detached: !windows,
        windowsHide: true,
        windowsVerbatimArguments: windows && !executable,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      record.child = child
      record.cwd = cwd
      writeLog(record, 'system', executable ? command : 'Starting service.')
      for (const [stream, input] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
        createInterface({ input, crlfDelay: Infinity }).on('line', (line) => writeLog(record, stream, line))
      }
      record.closed = new Promise((resolve) => child.once('close', resolve))
      child.once('exit', (code, terminationSignal) => {
        if (record.status === 'stopping') return
        // A descendant may survive the parent and ignore a graceful signal.
        if (!windows) {
          try {
            signalGroup(record, 'SIGKILL')
          } catch (error) {
            record.message = error.message
            writeLog(record, 'system', error.message)
            return
          }
        }
        if (record.status === 'starting' && record.port != null) {
          fail(record, `Process exited (${terminationSignal ?? code}) before port ${record.port} opened. Check the logs.`, 'early-exit')
        } else if (code === 0) {
          record.status = 'stopped'
          record.message = undefined
          writeLog(record, 'system', 'Process stopped.')
        } else {
          fail(record, `Process exited (${terminationSignal ?? code}). Check the application logs.`)
        }
      })
      await new Promise((resolve, reject) => {
        child.once('spawn', resolve)
        child.once('error', (error) => {
          if (record.status !== 'stopping') fail(record, error.message)
          reject(error)
        })
      })
      void waitUntilReady(record, slowAfterMs)
    } catch (error) {
      if (!['stopped', 'failed'].includes(record.status)) fail(record, error.message)
      throw error
    }
  }

  function start(app, workspacePath, beforeSpawn) {
    return startProcess(app, workspacePath, undefined, beforeSpawn)
  }

  function startExecutable(app, workspacePath, executable) {
    return startProcess(app, workspacePath, executable)
  }

  function portOwner(port) {
    return Array.from(records.values()).find((item) => item.port === port && activeStates.has(item.status))
  }

  function isPortReserved(port) {
    return Boolean(portOwner(port))
  }

  function isActive(id) {
    return activeStates.has(records.get(id)?.status)
  }

  async function terminate(record) {
    if (windows) {
      const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe')
      await exec(taskkill, ['/pid', String(record.child.pid), '/t', '/f'], {
        windowsHide: true, timeout: 8000,
      })
    } else {
      signalGroup(record, 'SIGTERM')
      await Promise.race([record.closed, delay(2_000, undefined, { ref: false })])
      // The shell may have exited while a descendant is still using the process group.
      signalGroup(record, 'SIGKILL')
    }
    await waitForProcessClose(record)
  }

  function cancelStart(id) {
    const record = records.get(id)
    if (record?.status !== 'starting' || !record.controller) return false
    record.controller.abort()
    return true
  }

  async function stop(id) {
    const record = records.get(id)
    if (!record || !activeStates.has(record.status)) return
    if (record.status === 'stopping') return record.stopping
    if (!record.child) {
      cancelStart(id)
      record.status = 'stopped'
      return
    }
    record.status = 'stopping'
    record.stopping = terminate(record).then(() => {
      record.status = 'stopped'
      record.reason = undefined
      record.message = undefined
      writeLog(record, 'system', 'Process stopped.')
    }).catch((error) => {
      record.status = 'running'
      record.message = 'Could not stop the service process tree. Try stopping it again.'
      writeLog(record, 'system', error.message)
      throw new Error(record.message, { cause: error })
    })
    return record.stopping
  }

  async function stopAll() {
    await Promise.allSettled(Array.from(records.keys(), stop))
  }

  function getStatus(isDesktopPort = () => false) {
    return Object.fromEntries(Array.from(records, ([id, record]) => {
      if (record.status === 'stopping' || (record.ownerId && !isActive(record.ownerId))) return [id, { status: 'stopped' }]
      const { status, message, reason, ownerId, port } = record
      if (reason === 'port-in-use') {
        const owner = portOwner(port)
        if (owner || isDesktopPort(port)) {
          return [id, { status, port, reason: 'reserved', ownerId: owner?.id, message: `Port ${port} is reserved by Boetheos.` }]
        }
      }
      return [id, { status, message, reason, ownerId, port }]
    }))
  }

  function getLogs(id) {
    return records.get(id)?.logs ?? []
  }

  function clearIssue(id) {
    const record = records.get(id)
    if (record && !isActive(id)) {
      Object.assign(record, { status: 'stopped', reason: undefined, message: undefined, ownerId: undefined, port: null })
    }
  }

  function getWorkingDirectory(id) {
    return records.get(id)?.cwd
  }

  function getRun(id) {
    const record = records.get(id)
    if (!record) return null
    const { child, port, status, generation } = record
    return { pid: child?.pid ?? null, port, status, generation }
  }

  async function prepareRestart(id, { workspacePath, application, launch }) {
    const record = records.get(id)
    if (!record?.fingerprint || record.status !== 'stopped' || application.id !== id) return null
    const cwd = await inside(workspacePath, application.path)
    if (cwd !== record.cwd || await launchFingerprint(cwd, application) !== record.fingerprint) return null
    return async (beforeSpawn) => {
      record.restarting = true
      try {
        return await launch(cwd, beforeSpawn)
      } finally {
        record.restarting = false
      }
    }
  }

  return { start, startExecutable, cancelStart, stop, stopAll, getStatus, getLogs, getRun, clearIssue, getWorkingDirectory, prepareRestart, isPortReserved, isActive }
}

function makeWorkspaceLifecycle({ stop, cancelStart, isActive, getWorkingDirectory, getStatus, prepareRestart }) {
  const removing = new Set()
  const removingServices = new Set()
  const runs = new Map()
  const stops = new Map()
  let switching
  const workspaceKey = (workspace) => JSON.stringify([workspace.id, workspace.path])

  async function start(workspace, application, launch, beforeSpawn) {
    if (switching) throw new Error('Wait for the Git branch switch to finish before starting services.')
    if (removingServices.has(application.id)) throw new Error('This service is being removed.')
    const key = workspaceKey(workspace)
    if (removing.has(key)) throw new Error('This workspace is being removed.')

    const current = runs.get(application.id)
    if (current && current.key !== key && (removing.has(current.key) || current.starting || isActive(application.id))) {
      throw new Error('Stop the running service before starting this one.')
    }
    if (current?.starting) return current.starting
    if (stops.has(application.id)) throw new Error('Wait for this service to stop before starting it.')
    if (current?.key === key && isActive(application.id)) return

    const controller = beforeSpawn && new AbortController()
    const run = { key, name: application.name, workspacePath: workspace.path, application, launch, controller,
      starting: Promise.resolve().then(() => launch(undefined, beforeSpawn, controller?.signal)) }
    runs.set(application.id, run)
    try {
      return await run.starting
    } finally {
      run.starting = undefined
      run.controller = undefined
    }
  }

  async function stopService(id) {
    runs.get(id)?.controller?.abort()
    const cancelled = cancelStart?.(id)
    if (switching && cancelled) {
      await switching.catch(() => {})
      return
    }
    if (switching) throw new Error('Wait for the Git branch switch to finish before stopping services.')
    if (stops.has(id)) return stops.get(id)
    const pending = Promise.resolve(runs.get(id)?.starting).catch(() => {}).then(() => stop(id))
    stops.set(id, pending)
    try {
      return await pending
    } finally {
      stops.delete(id)
    }
  }

  async function matchingServices(belongs) {
    await Promise.allSettled([...stops.values(), ...Array.from(runs.values(), (run) => run.starting)])
    const matches = []
    const directories = new Map()
    for (const [id, run] of runs) {
      if (!isActive(id)) continue
      const directory = getWorkingDirectory(id)
      if (!directories.has(directory)) directories.set(directory, await belongs(directory))
      if (directories.get(directory)) matches.push({ id, run, directory })
    }
    // An early service can exit while Git is inspecting another directory.
    return matches.filter(({ id, run }) => runs.get(id) === run && isActive(id))
  }

  async function previewSwitch(belongs) {
    if (switching) throw new Error('Wait for the Git branch switch to finish before previewing another switch.')
    return (await matchingServices(belongs)).map(({ id, run }) => ({ id, name: run.name }))
  }

  async function switchRepository(belongs, apply, { expectedIds, beforeStop, restartGroup } = {}) {
    if (switching || removing.size || removingServices.size) throw new Error('Wait for the other workspace operation before switching branches.')
    switching = Promise.resolve().then(async () => {
      const services = await matchingServices(belongs)
      const ids = services.map(({ id }) => id)
      if (expectedIds !== undefined && (!Array.isArray(expectedIds) || expectedIds.length !== ids.length ||
          ids.some(id => !expectedIds.includes(id)))) {
        throw new Error('The affected services changed. Review and confirm the branch switch again.')
      }
      await beforeStop?.(ids)
      const results = await Promise.allSettled(services.map(async ({ id }) => stop(id)))
      const stopped = []
      const stopFailures = []
      services.forEach((service, index) => {
        if (results[index].status === 'fulfilled' && !isActive(service.id)) stopped.push(service)
        else stopFailures.push(service.run.name)
      })

      let result
      let failure
      try {
        if (stopFailures.length) throw new Error(`Could not stop ${stopFailures.join(', ')}.`)
        result = await apply()
      } catch (error) {
        failure = error
      }

      // Never assume a rejected checkout left HEAD or the working tree intact.
      let verified = !failure
      if (failure && stopped.length && apply.verifyOriginal) {
        try {
          verified = await apply.verifyOriginal()
        } catch {
          verified = false
        }
      }
      const directories = new Map()
      const checks = await Promise.allSettled(stopped.map(async ({ id, run, directory }) => {
        if (!verified) return null
        const restart = prepareRestart ? await prepareRestart(id, run) : () => run.launch(directory)
        if (!restart) return null
        if (!directories.has(directory)) directories.set(directory, belongs(directory))
        return await directories.get(directory) ? restart : null
      }))
      const restartable = []
      const paused = []
      stopped.forEach((service, index) => {
        if (checks[index].status === 'fulfilled' && checks[index].value) restartable.push({ ...service, restart: checks[index].value })
        else paused.push(service.run.name)
      })
      const restarts = restartGroup
        ? await restartGroup(restartable, stopped, failure ? 'recovery' : 'git', apply.verifyTarget)
        : await Promise.allSettled(restartable.map(async ({ restart }) => restart()))
      const status = getStatus()
      const restartFailures = restartable.filter(({ id }, index) => restarts[index].status === 'rejected' ||
        !['starting', 'running'].includes(status[id]?.status)).map(({ run }) => run.name)
      const requested = restartable.length - restartFailures.length
      const migrationFailures = restartable.filter(({ id }) => status[id]?.reason === 'migration')
      const serviceOutput = [
        requested ? `Startup requested for ${requested} previously active ${requested === 1 ? 'service' : 'services'}.` : '',
        paused.length ? `Paused for review: ${paused.join(', ')}. Check the checkout, service folders, manifests, commands and ports before starting.` : '',
        ...migrationFailures.map(({ id, run }) => `${run.name}: ${status[id].message}`),
        restartFailures.length ? `Could not restart: ${restartFailures.join(', ')}. Check Services and Live logs.` : '',
      ].filter(Boolean).join('\n')
      if (failure) throw new Error([failure.message, serviceOutput].filter(Boolean).join('\n'), { cause: failure })
      if (restartFailures.length || paused.length) throw new Error([result.output, serviceOutput].filter(Boolean).join('\n'))
      return { output: [result.output, serviceOutput].filter(Boolean).join('\n') }
    })
    try {
      return await switching
    } finally {
      switching = undefined
    }
  }

  async function remove(resolveWorkspace, commit) {
    const workspace = await resolveWorkspace()
    if (!workspace) throw new Error('This workspace is unavailable.')
    if (switching) throw new Error('Wait for the Git branch switch to finish before removing this workspace.')
    const key = workspaceKey(workspace)
    if (removing.has(key)) throw new Error('This workspace is already being removed.')
    removing.add(key)
    try {
      const services = Array.from(runs).filter(([, run]) => run.key === key)
      for (const [id, run] of services) {
        run.controller?.abort()
        cancelStart?.(id)
      }
      await Promise.allSettled(services.map(([, run]) => run.starting))
      const results = await Promise.allSettled(services.map(([id]) => stop(id)))
      const failures = services.filter((_, index) => results[index].status === 'rejected')
      if (failures.length) {
        throw new Error(`Could not stop ${failures.map(([, run]) => run.name).join(', ')}. Stop these services and try again.`)
      }
      const result = await commit()
      for (const [id, run] of services) {
        if (runs.get(id) === run) runs.delete(id)
      }
      return result
    } finally {
      removing.delete(key)
    }
  }

  async function removeService(id, commit) {
    if (switching || removingServices.has(id)) throw new Error('Wait for the other workspace operation before removing this service.')
    removingServices.add(id)
    try {
      await stopService(id)
      const result = await commit()
      runs.delete(id)
      return result
    } finally {
      removingServices.delete(id)
    }
  }

  async function cancelStarts() {
    for (const [id, run] of runs) {
      run.controller?.abort()
      cancelStart?.(id)
    }
    await Promise.allSettled([switching, ...Array.from(runs.values(), run => run.starting)])
  }

  return { start, stop: stopService, remove, removeService, previewSwitch, switchRepository, cancelStarts, waitForSwitch: () => switching }
}

module.exports = { ...makeRunner(), makeRunner, makeWorkspaceLifecycle, validatePort, probe, portOpen, freePort, findProcessOnPort, terminateProcessByPid }
