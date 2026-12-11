const fs = require('node:fs/promises')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto')
const { createServer } = require('node:net')
const { setTimeout: delay } = require('node:timers/promises')
const runner = require('./processes.cjs')

const serviceId = 1
const migrationId = 2
const connectionHeader = 'X-Boetheos-Desktop-Key'
const challengeHeader = 'X-Boetheos-Desktop-Challenge'
const healthPath = '/__boetheos_desktop_health'
const launchAttempts = 5
const startupTimeout = 12_000

// Kept outside the Laravel source so a configured backend from an older
// installer can use the current desktop connection protocol.
const router = `<?php
$key = getenv('BOETHEOS_DESKTOP_KEY', true);
$route = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($route === '${healthPath}' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $challenge = $_SERVER['HTTP_X_BOETHEOS_DESKTOP_CHALLENGE'] ?? '';
    if ($key && preg_match('/^[a-f0-9]{64}$/D', $challenge)) {
        header('Content-Type: text/plain');
        header('Cache-Control: no-store');
        echo hash_hmac('sha256', $challenge, $key);
        return;
    }
}
if (!$key || !hash_equals($key, $_SERVER['HTTP_X_BOETHEOS_DESKTOP_KEY'] ?? '')) {
    http_response_code(404);
    return;
}
unset($_SERVER['HTTP_X_BOETHEOS_DESKTOP_KEY']);
$_SERVER['BOETHEOS_DESKTOP_VERIFIED'] = '1';
require getcwd().'/public/index.php';
`

async function inspectFolder(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
    throw new Error('Choose the Boetheos Laravel backend folder.')
  }

  try {
    const directory = await fs.realpath(folder)
    const composer = path.join(directory, 'composer.json')
    const manifest = await fs.stat(composer)
    if (manifest.isFile() && manifest.size <= 1024 * 1024) {
      const { name } = JSON.parse(await fs.readFile(composer, 'utf8'))
      if (['boetho/backend', 'boetheos/backend'].includes(name) && await hasFile(directory, 'artisan')) {
        return directory
      }
    }
  } catch {
    // An unreadable manifest means the folder cannot be launched.
  }
  throw new Error('Choose the Boetheos Laravel folder containing composer.json and artisan.')
}

async function hasFile(directory, name) {
  return fs.stat(path.join(directory, name)).then((file) => file.isFile(), () => false)
}

async function findBackendFolder(candidates) {
  for (const folder of candidates) {
    const match = await inspectFolder(folder).catch(() => null)
    if (match) return match
  }
  return null
}

function choosePort() {
  return new Promise((resolve, reject) => {
    const listener = createServer()
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', () => {
      const { port } = listener.address()
      listener.close((error) => error ? reject(error) : resolve(port))
    })
  })
}

async function proof(response, expected) {
  if (!response.body) return false
  const body = response.body.getReader()
  let result = ''
  try {
    if (!response.ok) return false
    while (true) {
      const { done, value } = await body.read()
      if (done) {
        return /^[a-f0-9]{64}$/.test(result) &&
          timingSafeEqual(Buffer.from(result), Buffer.from(expected))
      }
      result += Buffer.from(value).toString('utf8')
      if (result.length > 64) return false
    }
  } finally {
    void body.cancel().catch(() => {})
  }
}

function createBackendService({
  processes = runner.makeRunner(),
  fetch = globalThis.fetch,
  allocate = choosePort,
  reserved = runner.isPortReserved,
  probe = runner.probe,
  localDatabase,
} = {}) {
  let run = null
  let shutdown = null

  function status() {
    if (!run) return { state: 'stopped', folder: null }
    const processState = processes.getStatus()[serviceId]
    if (run.state === 'running' && processState?.status !== 'running') {
      run.state = 'failed'
      run.message = processState?.message || 'The local Laravel API exited. Review its logs and relaunch Boetheos.'
    }
    return { state: run.state, folder: run.folder, message: run.message }
  }

  function origin(current) {
    return `http://127.0.0.1:${current.port}`
  }

  async function verify(current) {
    const challenge = randomBytes(32).toString('hex')
    const expected = createHmac('sha256', current.secret).update(challenge).digest('hex')
    try {
      const response = await fetch(origin(current) + healthPath, {
        headers: { [challengeHeader]: challenge },
        redirect: 'error',
        signal: AbortSignal.any([current.abort.signal, AbortSignal.timeout(1600)]),
      })
      return await proof(response, expected)
    } catch {
      return false
    }
  }

  function environment(current) {
    return {
      BOETHEOS_DESKTOP_KEY: current.secret,
      BOETHEOS_LOCAL_DB: localDatabase,
      PHP_CLI_SERVER_WORKERS: undefined,
    }
  }

  async function migrate(current) {
    await processes.startExecutable({ id: migrationId, path: current.folder, command: 'PHP database migration', port: null },
      current.folder, {
        file: 'php', args: ['artisan', 'migrate', '--force', '--no-interaction'], env: environment(current),
      })
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      current.abort.signal.throwIfAborted()
      const state = processes.getStatus()[migrationId]
      if (state?.status === 'stopped') return
      if (state?.status === 'failed') {
        if (/spawn php ENOENT/i.test(state.message ?? '')) throw new Error('Install PHP CLI and relaunch Boetheos.')
        throw new Error('Boetheos could not prepare the workspace database. Review the migration logs in API diagnostics.')
      }
      await delay(100, undefined, { signal: current.abort.signal })
    }
    throw new Error('The workspace database migration timed out. Review API diagnostics.')
  }

  async function boot(current, excludedPorts) {
    current.folder = await inspectFolder(current.folder)
    if (!(await hasFile(current.folder, 'vendor/autoload.php'))) {
      throw new Error('Run composer install in the Laravel backend folder before opening Boetheos.')
    }
    if (!(await hasFile(current.folder, 'public/index.php'))) {
      throw new Error('The Laravel backend is missing public/index.php.')
    }
    if (!(await hasFile(current.folder, '.env'))) {
      throw new Error('Create and configure .env in the Laravel backend folder.')
    }

    current.abort.signal.throwIfAborted()
    if (localDatabase) await migrate(current)
    current.directory = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-api-'))
    const routerPath = path.join(current.directory, 'router.php')
    await fs.writeFile(routerPath, router, { flag: 'wx', mode: 0o600 })
    for (let attempt = 0; attempt < launchAttempts; attempt++) {
      current.abort.signal.throwIfAborted()
      const port = await allocate()
      if (excludedPorts.has(port) || reserved(port) || await probe(port, '::1')) continue
      current.port = port
      current.abort.signal.throwIfAborted()
      await processes.startExecutable({
        id: serviceId, path: current.folder,
        command: 'PHP local API', port,
      }, current.folder, {
        file: 'php',
        args: ['-S', `127.0.0.1:${port}`, '-t', 'public', routerPath],
        env: environment(current),
      })

      const deadline = Date.now() + startupTimeout
      while (Date.now() < deadline) {
        current.abort.signal.throwIfAborted()
        const processState = processes.getStatus()[serviceId]
        if (processState?.status === 'conflict') break
        if (processState?.status === 'failed') {
          const addressInUse = processes.getLogs(serviceId).some(({ message }) =>
            /address already in use|failed to listen|only one usage of each socket address/i.test(message))
          if (addressInUse) break
          if (/spawn php ENOENT/i.test(processState.message ?? '')) {
            throw new Error('Install PHP CLI, add it to your PATH, and relaunch Boetheos.')
          }
          throw new Error(processState.message ?? 'PHP failed to start. Review the backend logs.')
        }
        if (processState?.status === 'stopped') throw new Error('PHP exited before the Laravel API became ready.')
        if (processState?.status === 'running' && await verify(current)) {
          const response = await fetch(origin(current) + '/up', {
            headers: { [connectionHeader]: current.secret },
            redirect: 'error',
            signal: AbortSignal.any([current.abort.signal, AbortSignal.timeout(4000)]),
          })
          void response.body?.cancel().catch(() => {})
          if (!response.ok) throw new Error('Laravel did not pass its health check. Review the backend logs.')
          current.state = 'running'
          return
        }
        await delay(180, undefined, { signal: current.abort.signal })
      }
      const canRetry = processes.getStatus()[serviceId]?.status !== 'running'
      await processes.stop(serviceId)
      if (!canRetry) throw new Error('The local Laravel API did not confirm its identity. Review the backend logs.')
    }
    throw new Error('Could not find a free port for the local Laravel API. Relaunch Boetheos to retry.')
  }

  async function cleanup(current) {
    await Promise.all([processes.stop(serviceId), processes.stop(migrationId)])
    if (current.directory) await fs.rm(current.directory, { recursive: true, force: true })
  }

  async function start(folder, reservedPorts = []) {
    if (shutdown) {
      await shutdown
      return start(folder, reservedPorts)
    }
    if (run?.folder === folder && ['starting', 'running'].includes(status().state)) {
      await run.started
      return status()
    }
    if (run) {
      await stop()
      return start(folder, reservedPorts)
    }
    if (!folder) return status()
    const current = {
      folder, state: 'starting', port: null, directory: null,
      abort: new AbortController(), secret: randomBytes(32).toString('hex'),
    }
    run = current
    current.started = boot(current, new Set(reservedPorts)).catch(async (error) => {
      current.state = 'failed'
      current.message = error.message
      await cleanup(current).catch(() => {})
    })
    await current.started
    return status()
  }

  async function stop() {
    if (shutdown) return shutdown
    if (!run) return status()
    const current = run
    run = null
    current.abort.abort()
    shutdown = current.started.then(() => cleanup(current)).then(status)
    try {
      return await shutdown
    } finally {
      shutdown = null
    }
  }

  async function endpoint() {
    const current = run
    if (!current) throw new Error('Choose the Laravel backend folder to start Boetheos.')
    await current.started
    if (run !== current || status().state !== 'running') {
      throw new Error(current.message ?? 'The local Laravel API is starting. Try again shortly.')
    }
    if (!(await verify(current)) || run !== current || status().state !== 'running') {
      throw new Error('Boetheos could not verify its local Laravel API. Review the backend logs.')
    }
    return { origin: origin(current), headers: { [connectionHeader]: current.secret } }
  }

  return {
    start, stop, status, endpoint,
    logs: () => [...processes.getLogs(migrationId), ...processes.getLogs(serviceId)].slice(-500),
    port: () => run?.port,
  }
}

module.exports = { createBackendService, findBackendFolder, inspectFolder }
