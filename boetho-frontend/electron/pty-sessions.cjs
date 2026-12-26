const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const { userInfo } = require('node:os')
const path = require('node:path')

const windows = process.platform === 'win32'
const highWater = 128 * 1024
const lowWater = 32 * 1024
const maxInput = 64 * 1024

function shellProfile(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request) ||
      Object.keys(request).some(key => !['serviceId', 'tmux', 'shell', 'command'].includes(key))) {
    throw new Error('Invalid terminal request.')
  }
  const { command, serviceId, tmux, shell } = request
  if (serviceId !== undefined && (!Number.isSafeInteger(serviceId) || serviceId < 1)) {
    throw new Error('Invalid service.')
  }
  if (command !== undefined && (typeof command !== 'string' || !command.trim() ||
      command.length > 4096 || /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(command))) {
    throw new Error('Use a single command without control characters.')
  }
  if (shell !== undefined && (!windows || !['powershell', 'cmd'].includes(shell))) {
    throw new Error('Unsupported shell.')
  }
  if (tmux !== undefined) {
    if (command !== undefined || typeof tmux !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/.test(tmux)) {
      throw new Error('Choose a valid tmux name without a command.')
    }
    if (process.platform !== 'darwin') throw new Error('Shared sessions require macOS.')
    const file = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find(candidate => {
      try { fs.accessSync(candidate, fs.constants.X_OK); return true } catch { return false }
    })
    if (!file) throw new Error('Install tmux with Homebrew or choose New shell.')
    // The PTY owns only this client. Never send kill-session (or a prefix key)
    // to a server that may already belong to another terminal.
    return [file, ['new-session', '-A', '-s', tmux]]
  }
  if (windows) {
    const system = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
    return [path.join(system, shell === 'cmd' ? 'cmd.exe' : 'WindowsPowerShell\\v1.0\\powershell.exe'), []]
  }
  const file = process.env.SHELL || userInfo().shell || '/bin/sh'
  if (!path.isAbsolute(file)) throw new Error('Configure an absolute login shell path.')
  return [file, ['-il']]
}

function environment() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(?:BOETH|ELECTRON_|VITE_|NODE_OPTIONS$|TMUX(?:_PANE)?$|STY$|WINDOW(?:ID)?$|TERMCAP$|COLUMNS$|LINES$)/i.test(key)))
  if (!windows) {
    env.PATH = [...new Set([...(env.PATH || '').split(':'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].filter(Boolean))].join(':')
    env.LANG ||= 'en_US.UTF-8'
  }
  return { ...env, TERM_PROGRAM: 'Boetheos', COLORTERM: 'truecolor' }
}

function createPtySessions(emit) {
  const sessions = new Map()

  function lookup(root, id) {
    const session = sessions.get(id)
    if (!session || session.root !== root) throw new Error('Terminal not found for this workspace.')
    return session
  }

  // root and folder are revalidated by the workspace IPC handler, not supplied
  // in ShellRequest. Do not resolve or execute an arbitrary renderer path here.
  function create(root, folder, request) {
    if (sessions.size >= 16) throw new Error('Close a terminal before opening another.')
    if (!path.isAbsolute(root) || !path.isAbsolute(folder)) throw new Error('Invalid terminal folder.')
    const [file, args] = shellProfile(request)
    const id = randomUUID()
    let pty
    try {
      // Keep external launching available even when a native build is missing.
      pty = require('node-pty').spawn(file, args, {
        name: 'xterm-256color', cols: 80, rows: 24, cwd: folder, env: environment(),
      })
    } catch {
      throw new Error('Could not start an interactive terminal. Try the external terminal instead.')
    }
    const session = { root, serviceId: request.serviceId, pty, pending: 0, paused: false }
    sessions.set(id, session)
    pty.onData(data => {
      if (!sessions.has(id) || !data.length) return
      // Credit is counted in UTF-16 code units on both sides of IPC. Pause the
      // PTY itself, not an unbounded JS queue, until xterm finishes parsing.
      session.pending += data.length
      if (session.pending >= highWater && !session.paused) {
        session.paused = true
        pty.pause()
      }
      emit({ id, data })
    })
    pty.onExit(({ exitCode, signal }) => {
      if (sessions.delete(id)) emit({ id, exit: signal ? 128 + signal : exitCode })
    })
    if (request.command !== undefined) {
      // Type into this fresh interactive shell only. No -c, CR or LF.
      try { pty.write(request.command) } catch (error) {
        close(root, id)
        throw error
      }
    }
    return id
  }

  function ack(id, size) {
    const session = sessions.get(id)
    if (!session) return // A write callback may follow close/exit.
    if (!Number.isSafeInteger(size) || size <= 0 || size > session.pending) {
      throw new Error('Invalid terminal output acknowledgement.')
    }
    session.pending -= size
    if (session.paused && session.pending <= lowWater) {
      session.paused = false
      session.pty.resume()
    }
  }

  function input(root, id, data) {
    const { pty } = lookup(root, id)
    if (typeof data !== 'string' || !data.length || data.length > maxInput) throw new Error('Invalid terminal input.')
    pty.write(data)
  }

  function resize(root, id, cols, rows) {
    const { pty } = lookup(root, id)
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || cols > 1000 || rows < 1 || rows > 500) {
      throw new Error('Invalid terminal dimensions.')
    }
    pty.resize(cols, rows)
  }

  function close(root, id) {
    const { pty } = lookup(root, id)
    sessions.delete(id)
    // Close the Unix PTY master as well as hanging up the leader so foreground
    // jobs in a different process group also lose their controlling terminal.
    if (windows) pty.kill()
    else pty.destroy()
    emit({ id, exit: 129 })
  }

  function matches(session, root, serviceId) {
    return (root === undefined || root === session.root) &&
      (serviceId === undefined || session.serviceId === serviceId)
  }

  function closeAll(root, serviceId) {
    for (const [id, session] of sessions) {
      if (matches(session, root, serviceId)) close(session.root, id)
    }
  }

  function has(root, serviceId) {
    return [...sessions.values()].some(session => matches(session, root, serviceId))
  }

  return { create, input, resize, close, ack, closeAll, has }
}

module.exports = { createPtySessions }
