const { execFile, spawn } = require('node:child_process')
const { createConnection } = require('node:net')
const { createInterface } = require('node:readline')
const { setTimeout: delay } = require('node:timers/promises')
const { homedir, userInfo } = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')
const { inside } = require('./workspaces.cjs')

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
 * macOS uses `lsof -ti :port`, Windows uses `netstat -ano`.
 * @param {number} port
 * @returns {Promise<number[]>}
 */
async function findProcessOnPort(port) {
  validatePort(port)
  const pids = new Set()

  try {
    if (windows) {
      const { stdout } = await exec('netstat', ['-ano'], { windowsHide: true, timeout: 3000 })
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
      try {
        const { stdout } = await exec('lsof', ['-ti', `:${port}`], { timeout: 3000 })
        for (const rawPid of stdout.split(/\s+/)) {
          const pid = Number.parseInt(rawPid.trim(), 10)
          if (Number.isSafeInteger(pid) && pid > 0) pids.add(pid)
        }
      } catch (err) {
        if (err.code !== 1) throw err
      }
    }
  } catch (error) {
    console.error(`Failed to inspect port ${port}:`, error.message)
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
    await exec(taskkill, ['/pid', String(pid), '/t', '/f'], {
      windowsHide: true,
      timeout: 5000,
    })
  } else {
    try {
      process.kill(pid, 'SIGTERM')
      await delay(500)
      process.kill(pid, 'SIGKILL')
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
  }
}

/**
 * Detects and terminates any process occupying the target port.
 * @param {number} port
 * @returns {Promise<boolean>} true if port was freed, false if already free
 */
async function freePort(port) {
  if (!(await portOpen(port))) return false

  const pids = await findProcessOnPort(port)
  if (pids.length === 0) return false

  for (const pid of pids) {
    await terminateProcessByPid(pid)
  }

  await delay(300)
  return !(await portOpen(port))
}

async function portOpen(port) {
  const results = await Promise.all([probe(port, '127.0.0.1'), probe(port, '::1')])
  return results.some(Boolean)
}

function writeLog(record, stream, message) {
  record.logs.push({ time: new Date().toISOString(), stream, message: message.slice(0, 8000) })
  if (record.logs.length > maxLogs) record.logs.shift()
}

function fail(record, message) {
  record.status = 'failed'
  record.message = message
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

async function waitUntilReady(record, port) {
  if (port == null) {
    await delay(800)
    if (record.status === 'starting') record.status = 'running'
    return
  }
  const deadline = Date.now() + 30_000
  while (record.status === 'starting') {
    if (await portOpen(port)) {
      if (record.status === 'starting') {
        record.status = 'running'
        record.message = undefined
        writeLog(record, 'system', `Listening on port ${port}.`)
      }
      return
    }
    if (record.status === 'starting' && !record.message && Date.now() >= deadline) {
      record.message = `Still waiting for port ${port}. Check the configured port and logs.`
      writeLog(record, 'system', record.message)
    }
    await delay(record.message ? 1200 : 350)
  }
}

function makeRunner() {
  const records = new Map()

  async function startProcess(app, workspacePath, executable) {
    const { id, command, port } = app
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Save the application before starting it.')
    if (typeof command !== 'string' || !command.trim() || command.length > 4096) {
      throw new Error('Enter a valid startup command.')
    }
    if (port != null) validatePort(port)
    if (activeStates.has(records.get(id)?.status)) return
    const reserved = port != null && isPortReserved(port)
    const record = { status: 'starting', port, logs: [], child: null, closed: null, message: undefined }
    records.set(id, record)
    if (reserved) {
      record.status = 'conflict'
      record.message = `Port ${port} is reserved by another Boetheos application.`
      writeLog(record, 'system', record.message)
      return
    }
    try {
      const cwd = await inside(workspacePath, app.path)
      const shell = windows ? (process.env.ComSpec || 'cmd.exe') : (process.env.SHELL || userInfo().shell || '/bin/sh')
      const env = {
        ...process.env,
        ...(!windows && { PATH: await developerPath(shell) }),
        ...executable?.env,
      }
      const occupied = port != null && await portOpen(port)
      if (record.status !== 'starting') return
      if (occupied) {
        record.status = 'conflict'
        record.message = `Port ${port} is already in use.`
        writeLog(record, 'system', record.message)
        return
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
      writeLog(record, 'system', `$ ${command}`)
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
        if (code === 0) {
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
      void waitUntilReady(record, port)
    } catch (error) {
      if (!['stopped', 'failed'].includes(record.status)) fail(record, error.message)
      throw error
    }
  }

  function start(app, workspacePath) {
    return startProcess(app, workspacePath)
  }

  function startExecutable(app, workspacePath, executable) {
    return startProcess(app, workspacePath, executable)
  }

  function isPortReserved(port) {
    return Array.from(records.values()).some((item) => item.port === port && activeStates.has(item.status))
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

  async function stop(id) {
    const record = records.get(id)
    if (!record || !activeStates.has(record.status)) return
    if (record.status === 'stopping') return record.stopping
    if (!record.child) {
      record.status = 'stopped'
      return
    }
    record.status = 'stopping'
    record.stopping = terminate(record).then(() => {
      record.status = 'stopped'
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

  function getStatus() {
    return Object.fromEntries(Array.from(records, ([id, record]) => [id, {
      status: record.status === 'stopping' ? 'stopped' : record.status,
      message: record.message,
    }]))
  }

  function getLogs(id) {
    return records.get(id)?.logs ?? []
  }

  function getWorkingDirectory(id) {
    return records.get(id)?.cwd
  }

  return { start, startExecutable, stop, stopAll, getStatus, getLogs, getWorkingDirectory, isPortReserved, isActive }
}

function makeWorkspaceLifecycle({ stop, isActive, getWorkingDirectory, getStatus }) {
  const removing = new Set()
  const removingServices = new Set()
  const runs = new Map()
  const stops = new Map()
  let switching
  const workspaceKey = (workspace) => JSON.stringify([workspace.id, workspace.path])

  async function start(workspace, application, launch) {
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

    const run = { key, name: application.name, launch, starting: Promise.resolve().then(launch) }
    runs.set(application.id, run)
    try {
      return await run.starting
    } finally {
      run.starting = undefined
    }
  }

  async function stopService(id) {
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

  async function switchRepository(belongsToRepository, apply) {
    if (switching || removing.size || removingServices.size) throw new Error('Wait for the other workspace operation before switching branches.')
    switching = Promise.resolve().then(async () => {
      await Promise.allSettled([...stops.values(), ...Array.from(runs.values(), (run) => run.starting)])
      const services = []
      for (const [id, run] of runs) {
        if (!isActive(id)) continue
        const directory = getWorkingDirectory(id)
        if (await belongsToRepository(directory) && isActive(id)) services.push([id, run, directory])
      }
      const results = await Promise.allSettled(services.map(([id]) => stop(id)))
      const stopped = services.filter((_, index) => results[index].status === 'fulfilled')
      const stopFailures = services.filter((_, index) => results[index].status === 'rejected')

      let result
      let failure
      try {
        if (stopFailures.length) throw new Error(`Could not stop ${stopFailures.map(([, run]) => run.name).join(', ')}.`)
        result = await apply()
      } catch (error) {
        failure = error
      }

      const restarts = await Promise.allSettled(stopped.map(async ([, run, directory]) => run.launch(directory)))
      const status = getStatus()
      const restartFailures = stopped.filter(([id], index) => restarts[index].status === 'rejected' ||
        !['starting', 'running'].includes(status[id]?.status)).map(([, run]) => run.name)
      const requested = stopped.length - restartFailures.length
      const serviceOutput = [
        requested ? `Startup requested for ${requested} previously active ${requested === 1 ? 'service' : 'services'}.` : '',
        restartFailures.length ? `Could not restart: ${restartFailures.join(', ')}. Check Services and Live logs.` : '',
      ].filter(Boolean).join('\n')
      if (failure) throw new Error([failure.message, serviceOutput].filter(Boolean).join('\n'), { cause: failure })
      if (restartFailures.length) throw new Error([result.output, serviceOutput].filter(Boolean).join('\n'))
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

  return { start, stop: stopService, remove, removeService, switchRepository, waitForSwitch: () => switching }
}

module.exports = { ...makeRunner(), makeRunner, makeWorkspaceLifecycle, validatePort, probe, portOpen, freePort, findProcessOnPort, terminateProcessByPid }
