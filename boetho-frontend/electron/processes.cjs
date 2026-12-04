const { execFile, spawn } = require('node:child_process')
const { createConnection } = require('node:net')
const { createInterface } = require('node:readline')
const { setTimeout: delay } = require('node:timers/promises')
const { userInfo } = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')
const { inside } = require('./workspaces.cjs')

const maxLogs = 500
const activeStates = new Set(['starting', 'running', 'stopping'])
const windows = process.platform === 'win32'
const exec = promisify(execFile)
const shellPath = [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']
  .filter(Boolean).join(':')
let resolvedPath

function developerPath(shell) {
  resolvedPath ??= new Promise((resolve) => {
    execFile(shell, ['-lic', 'printf "\\nBOETHO_PATH=%s\\n" "$PATH"'], {
      env: { ...process.env, PATH: shellPath },
      timeout: 4_000,
      maxBuffer: 128 * 1024,
    }, (_error, stdout) => {
      resolve(/^BOETHO_PATH=(.+)$/m.exec(stdout)?.[1] ?? shellPath)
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
    if (error.code !== 'ESRCH') writeLog(record, 'system', error.message)
  }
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
    const record = { status: 'starting', port, logs: [], child: null, exit: null, message: undefined }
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
      writeLog(record, 'system', `$ ${command}`)
      for (const [stream, input] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
        createInterface({ input, crlfDelay: Infinity }).on('line', (line) => writeLog(record, stream, line))
      }
      record.exit = new Promise((resolve) => {
        child.once('error', (error) => {
          if (record.status === 'stopping') record.status = 'stopped'
          else fail(record, error.message)
          resolve()
        })
        child.once('exit', (code, terminationSignal) => {
          if (record.status === 'stopping' || code === 0) {
            record.status = 'stopped'
            record.message = undefined
            writeLog(record, 'system', 'Process stopped.')
          } else {
            fail(record, `Process exited (${terminationSignal ?? code}). Check the application logs.`)
          }
          // Clear descendants if the program's parent exited ahead of them.
          if (!windows) signalGroup(record, 'SIGTERM')
          resolve()
        })
      })
      void waitUntilReady(record, port)
    } catch (error) {
      if (record.status !== 'stopped') fail(record, error.message)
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

  async function terminate(record) {
    if (windows) {
      const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe')
      try {
        await exec(taskkill, ['/pid', String(record.child.pid), '/t', '/f'], {
          windowsHide: true, timeout: 8000,
        })
      } catch (error) {
        if (record.status === 'stopping') {
          record.status = 'running'
          record.message = 'Windows could not stop this process tree. Retry Stop or close it from Task Manager.'
          writeLog(record, 'system', record.message)
          throw new Error(record.message, { cause: error })
        }
      }
      await record.exit
      return
    }
    signalGroup(record, 'SIGTERM')
    await Promise.race([record.exit, delay(2000)])
    // The shell may have exited while a descendant is still using the process group.
    signalGroup(record, 'SIGKILL')
    await record.exit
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
    record.stopping = terminate(record)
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

  return { start, startExecutable, stop, stopAll, getStatus, getLogs, isPortReserved }
}

module.exports = { ...makeRunner(), makeRunner, validatePort, probe }
