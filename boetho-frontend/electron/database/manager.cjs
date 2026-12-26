const path = require('node:path')
const { fork } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { resolveConnection } = require('./settings.cjs')

// One live connection per window. Replacement also invalidates a pending
// filesystem lookup; a stale result must never open a second worker.
function createDatabaseManager(resolveFolder, excluded, timeout = 10000) {
  let current

  function disconnect(root, id, serviceId) {
    const session = current
    if (!session || (root !== undefined && session.root !== root) || (id !== undefined && session.id !== id) ||
        (serviceId !== undefined && session.serviceId !== serviceId)) return
    current = undefined
    session.finish?.({ error: 'Connection closed.' })
    // A synchronous SQLite step can outlive Worker.terminate(). A dedicated
    // process lets Stop interrupt native code and releases its file handles.
    if (session.worker) {
      session.worker.kill('SIGKILL')
      return session.exited
    }
  }

  function active(root, id) {
    if (!current?.metadata || current.root !== root || current.id !== id) throw new Error('Reconnect to the selected database.')
    return current
  }

  function receive(session, query) {
    if (session.finish) throw new Error('A database read is already in progress.')
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        session.finish({ error: 'Database timed out and disconnected. Reconnect to retry.' })
        void disconnect(session.root, session.id)
      }, timeout)
      session.finish = ({ error, value }) => {
        clearTimeout(timer)
        session.finish = undefined
        if (error) reject(new Error(error))
        else resolve(value)
      }
      if (query !== undefined) session.worker.send({ query })
    })
  }

  async function connect(root, input) {
    void disconnect()
    const session = { id: randomUUID(), root, serviceId: input.serviceId }
    current = session
    try {
      const folder = await resolveFolder(root, input.serviceId)
      const config = await resolveConnection(root, folder, input, excluded)
      if (session !== current) throw new Error('Connection cancelled.')
      session.config = config
      const worker = fork(path.join(__dirname, 'worker.cjs'), [], {
        env: { ELECTRON_RUN_AS_NODE: '1', SystemRoot: process.env.SystemRoot },
        execArgv: ['--max-old-space-size=160'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        serialization: 'advanced',
      })
      session.worker = worker
      session.exited = new Promise(resolve => worker.once('close', () => resolve()))
      const failed = () => {
        session.finish?.({ error: 'Database worker stopped. Reconnect to retry.' })
        if (current === session) current = undefined
      }
      worker.on('error', failed).on('exit', failed)
      worker.on('message', result => session.finish?.(result))
      const opening = receive(session)
      worker.send({ config })
      session.metadata = await opening
      if (session !== current) throw new Error('Connection cancelled.')
      return { ...session.metadata, id: session.id }
    } catch (error) {
      void disconnect(root, session.id)
      throw error
    }
  }

  function change(root, id, database) {
    const { config, metadata, serviceId } = active(root, id)
    if (config.engine === 'sqlite' || !metadata.databases.includes(database)) throw new Error('Select an available database.')
    return connect(root, { ...config, filename: undefined, serviceId, database })
  }

  function read(root, id, query) {
    if (!query?.table) throw new Error('Choose a table.')
    return receive(active(root, id), query)
  }
  return { connect, change, read, disconnect }
}

module.exports = { createDatabaseManager }
