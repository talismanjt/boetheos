const fs = require('node:fs/promises')
const path = require('node:path')
const runner = require('./processes.cjs')

const serviceId = 1
const active = new Set(['starting', 'running'])

async function inspectFolder(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
    throw new Error('Choose the Boetho Laravel backend folder.')
  }

  try {
    const directory = await fs.realpath(folder)
    const composer = path.join(directory, 'composer.json')
    const manifest = await fs.stat(composer)
    if (manifest.isFile() && manifest.size <= 1024 * 1024) {
      const { name } = JSON.parse(await fs.readFile(composer, 'utf8'))
      if (name === 'boetho/backend' && (await fs.stat(path.join(directory, 'artisan'))).isFile()) {
        return directory
      }
    }
  } catch {
    // A missing or unreadable manifest means the folder cannot be launched.
  }
  throw new Error('Choose the Boetho Laravel folder containing composer.json and artisan.')
}

async function hasFile(directory, name) {
  return fs.stat(path.join(directory, name)).then((file) => file.isFile(), () => false)
}

async function isBoethoAuthResponse(response) {
  if (!response.body) return false
  if (response.status !== 401 || !response.headers.get('content-type')?.includes('application/json')) {
    void response.body.cancel().catch(() => {})
    return false
  }

  const body = response.body.getReader()
  const chunks = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await body.read()
      if (done) return JSON.parse(Buffer.concat(chunks, length).toString('utf8')).message === 'Unauthenticated.'
      length += value.byteLength
      if (length > 1024) return false
      chunks.push(value)
    }
  } catch {
    return false
  } finally {
    void body.cancel().catch(() => {})
  }
}

function createBackendService({
  processes = runner.makeRunner(),
  port = 8090,
  fetch = globalThis.fetch,
  probe = runner.probe,
} = {}) {
  const url = `http://127.0.0.1:${port}`
  let folder = null
  let lastProbe
  let pending = Promise.resolve()

  function runSerially(operation) {
    const next = pending.then(operation)
    pending = next.catch(() => {})
    return next
  }

  async function checkReachability() {
    if (!(await probe(port, '127.0.0.1'))) {
      return { occupied: await probe(port, '::1'), ready: false }
    }

    const options = {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(1000),
    }
    try {
      const [health, auth] = await Promise.all([
        fetch(`${url}/up`, options),
        fetch(`${url}/api/auth/me`, options),
      ])
      void health.body?.cancel().catch(() => {})
      const expectedAuth = await isBoethoAuthResponse(auth)
      return { occupied: true, ready: health.ok && expectedAuth }
    } catch {
      return { occupied: true, ready: false }
    }
  }

  function check() {
    const now = Date.now()
    if (!lastProbe || now >= lastProbe.until) {
      lastProbe = { until: now + 1000, result: checkReachability() }
    }
    return lastProbe.result
  }

  async function status() {
    const endpoint = await check()
    const processState = processes.getStatus()[serviceId]
    if (active.has(processState?.status)) {
      if (endpoint.ready) return { state: 'running', folder }
      return {
        state: 'starting',
        folder,
        message: processState.message ?? (endpoint.occupied
          ? 'Laravel is listening. Waiting for Boetho health checks; review the logs if this continues.'
          : 'Waiting for Laravel to listen on its local port.'),
      }
    }
    if (endpoint.ready) return { state: 'external', folder }
    if (endpoint.occupied) {
      return {
        state: 'conflict',
        folder,
        message: `Port ${port} is occupied, and the listener did not pass Boetho’s health checks.`,
      }
    }
    if (processState?.status === 'failed' || processState?.status === 'conflict') {
      return { state: processState.status, folder, message: processState.message }
    }
    return { state: 'stopped', folder }
  }

  function start(selectedFolder) {
    return runSerially(async () => {
      lastProbe = undefined
      const current = await status()
      if (['running', 'starting', 'external'].includes(current.state)) return current
      if (current.state === 'conflict' && (await check()).occupied) return current

      folder = await inspectFolder(selectedFolder)
      if (!(await hasFile(folder, 'vendor/autoload.php'))) {
        throw new Error('Run composer install in the selected backend folder before starting Laravel.')
      }
      if (!(await hasFile(folder, '.env'))) {
        throw new Error('Create and configure .env in the backend folder before starting Laravel.')
      }

      await processes.start({
        id: serviceId,
        path: folder,
        command: `php artisan serve --host=127.0.0.1 --port=${port} --no-ansi --no-interaction`,
        port,
      }, folder)
      lastProbe = undefined
      return status()
    })
  }

  function stop() {
    return runSerially(async () => {
      if (active.has(processes.getStatus()[serviceId]?.status)) await processes.stop(serviceId)
      lastProbe = undefined
      return status()
    })
  }

  function logs() {
    return processes.getLogs(serviceId)
  }

  return { start, stop, status, logs }
}

module.exports = { createBackendService, inspectFolder }
