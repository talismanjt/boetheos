const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { mkdir, mkdtemp, rm, writeFile } = require('node:fs/promises')
const { createServer } = require('node:net')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { test } = require('node:test')
const { promisify } = require('node:util')
const { freePort, getLogs, getStatus, makeRunner, start, stopAll } = require('../processes.cjs')

test('generated launch flags must still match the saved port and current Vite script', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'boetho-launch-review-'))
  const runner = makeRunner()
  t.after(async () => {
    await runner.stopAll()
    await rm(root, { recursive: true, force: true })
  })
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { dev: 'vite --port 4100' } }))
  for (const command of ['npm run dev -- --strictPort', 'npm run dev -- --port 4101 --strictPort',
    'php artisan serve --host=127.0.0.1 --port=4100']) {
    await runner.start({ id: 1, path: root, command, port: 4101 }, root)
    assert.equal(runner.getStatus()[1].reason, 'port-mismatch')
    assert.equal(runner.getRun(1).pid, null)
  }
})

test('unknown port availability fails closed without offering listener termination or launching a process', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'boetho-unknown-port-'))
  const checks = []
  const runner = makeRunner({ portCheck: async port => {
    checks.push(port)
    return 'unknown'
  } })
  t.after(async () => {
    await runner.stopAll()
    await rm(root, { recursive: true, force: true })
  })
  assert.equal(runner.getRun(1), null)
  await runner.start({ id: 1, path: root, command: 'node secret-marker', port: 4212 }, root)
  assert.deepEqual(checks, [4212])
  assert.equal(runner.getRun(1).pid, null)
  assert.equal(runner.getStatus()[1].status, 'failed')
  assert.notEqual(runner.getStatus()[1].reason, 'port-in-use')
  assert.match(runner.getStatus()[1].message, /Could not verify.*4212/)
  assert.doesNotMatch(JSON.stringify(runner.getLogs(1)), /secret-marker/)
  assert.equal(runner.isPortReserved(4212), false)
})

test('port recovery cannot stop a replacement listener, a new managed reservation or a cancelled target', async (t) => {
  const listener = createServer()
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve))
  t.after(() => { if (listener.listening) listener.close() })
  const { port } = listener.address()
  let pid = 123
  let reserved = false
  const options = {
    eligible: () => !reserved,
    inspect: async () => [pid],
    terminate: () => assert.fail('terminated an unapproved listener'),
  }
  assert.equal(await freePort(port, { ...options, confirm: () => false }), false)
  assert.equal(await freePort(port, { ...options, confirm: async () => false }), false)
  await assert.rejects(freePort(port, { ...options, inspect: async () => [pid, pid + 1], confirm: () => true }), /single listener/)
  await assert.rejects(freePort(port, { ...options, confirm: () => { pid++; return true } }), /changed/)
  await assert.rejects(freePort(port, { ...options, confirm: () => { reserved = true; return true } }), /changed/)
  assert.equal(listener.listening, true)
  reserved = false
  const events = []
  assert.equal(await freePort(port, {
    eligible: options.eligible,
    inspect: async () => { events.push('inspect'); return [pid] },
    confirm: async target => { events.push('confirm ' + target); return true },
    terminate: target => {
      events.push('stop ' + target)
      return new Promise(resolve => listener.close(resolve))
    },
  }), true)
  assert.deepEqual(events, ['inspect', `confirm ${pid}`, 'inspect', `stop ${pid}`])
})

test('legacy Next dev refuses a mismatched expected port, then releases its folder after failure or cancellation', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'boetho-legacy-'))
  const runner = makeRunner()
  t.after(async () => {
    await runner.stopAll()
    await rm(root, { recursive: true, force: true })
  })
  await writeFile(path.join(root, 'package.json'), '{"scripts":{"dev":"next dev --turbopack"}}')
  const app = { id: 10, path: root, command: 'npm run dev', port: 4021 }
  const first = runner.start(app, root)
  await runner.stop(10)
  await first
  assert.equal(runner.getStatus()[10].status, 'stopped')
  for (const id of [11, 12]) {
    await runner.start({ ...app, id }, root)
    assert.equal(runner.getStatus()[id].reason, 'port-mismatch')
    assert.match(runner.getStatus()[id].message, /3000/)
    assert.equal(runner.getWorkingDirectory(id), undefined)
  }
  runner.clearIssue(12)
  assert.equal(runner.getStatus()[12].status, 'stopped')
})

test('a missing launcher refreshes a cached PATH once, never echoes arguments, and recovers on manual retry', {
  skip: process.platform === 'win32',
}, async (t) => {
  const home = await mkdtemp(path.join(tmpdir(), 'boetho-launcher-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const shell = path.join(home, 'shell')
  await writeFile(shell, `#!/bin/sh
if [ "$1" = -lic ]; then
  echo probe >> "$HOME/count"
  if [ -f "$HOME/ready" ]; then echo "BOETHO_PATH=$HOME/new"; else echo "BOETHO_PATH=$HOME/old"; fi
  exit
fi
exec /bin/sh "$@"
`, { mode: 0o700 })
  await mkdir(path.join(home, 'new'))
  await writeFile(path.join(home, 'new', 'pnpm'), '#!/bin/sh\necho ran\n', { mode: 0o700 })
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', `
    const fs = require('node:fs')
    const { start, getStatus, getLogs } = require(process.argv[1])
    const root = process.env.HOME
    async function run() {
      const app = { id: 1, path: root, command: 'pnpm run dev --private-marker', port: null }
      await start({ ...app, id: 2, command: 'true' }, root)
      await start(app, root)
      const failed = getStatus()[1]
      const count = fs.readFileSync(root + '/count', 'utf8').trim().split('\\n').length
      const failedLogs = getLogs(1)
      fs.writeFileSync(root + '/ready', '')
      await start(app, root)
      while (['starting', 'running'].includes(getStatus()[1].status)) await new Promise(resolve => setTimeout(resolve, 10))
      console.log(JSON.stringify({ failed, count, failedLogs, logs: getLogs(1) }))
    }
    run()
  `, require.resolve('../processes.cjs')], { env: { HOME: home, SHELL: shell, PATH: '/bin' }, timeout: 10000 })
  const result = JSON.parse(stdout)
  assert.equal(result.count, 2)
  assert.equal(result.failed.reason, 'missing-tool')
  assert.match(result.failed.message, /pnpm.*retry/i)
  assert.doesNotMatch(stdout, /private-marker|BOETHO_PATH|boetho-launcher-/)
  assert.equal(result.logs.filter(({ message }) => message === 'ran').length, 1)
})

test('a slow listener can recover, a clean early exit fails, and only a busy listener offers port recovery', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'boetho-readiness-'))
  const runner = makeRunner({ slowAfterMs: 20 })
  const listener = createServer()
  t.after(async () => {
    if (listener.listening) listener.close()
    await runner.stopAll()
    await rm(root, { recursive: true, force: true })
  })
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
  const { port } = listener.address()
  const app = { id: 1, path: root, command: `"${process.execPath}" slow.cjs`, port }
  await writeFile(path.join(root, 'slow.cjs'), `setTimeout(() => require('node:net').createServer().listen(${port}, '127.0.0.1'), 1200)`)
  await runner.start(app, root)
  assert.equal(runner.getStatus()[1].reason, 'port-in-use')
  assert.equal(runner.getStatus(value => value === port)[1].reason, 'reserved')
  assert.equal(listener.listening, true)
  await new Promise((resolve) => listener.close(resolve))
  await runner.start({ ...app, id: 2 }, root)
  const run = runner.getRun(2)
  assert.ok(Number.isSafeInteger(run.pid) && run.pid > 1)
  assert.ok(Number.isSafeInteger(run.generation))
  assert.deepEqual(Object.keys(run).sort(), ['generation', 'pid', 'port', 'status'])
  assert.equal(run.port, port)
  assert.equal(runner.getStatus()[1].reason, 'reserved')
  assert.equal(runner.getStatus()[1].ownerId, 2)
  await runner.stop(2)
  assert.equal(runner.getRun(2).status, 'stopped')
  assert.equal(run.status, 'starting')
  await runner.start(app, root)
  assert.notEqual(runner.getRun(1).generation, run.generation)
  const until = async (predicate) => {
    const end = Date.now() + 5000
    while (!predicate(runner.getStatus()[1]) && Date.now() < end) await delay(20)
    assert.ok(predicate(runner.getStatus()[1]))
  }
  await until(state => state.reason === 'slow' && state.status === 'starting')
  await until(state => state.status === 'running' && !state.reason && !state.message)
  const generation = runner.getRun(1).generation
  await runner.stop(1)
  await runner.start({ ...app, command: `"${process.execPath}" -e "process.exit(0)"` }, root)
  assert.notEqual(runner.getRun(1).generation, generation)
  await until(state => state.status === 'failed' && state.reason === 'early-exit')
  assert.match(runner.getStatus()[1].message, new RegExp(String(port)))
})

test('a failed desktop login probe leaves pnpm available and the next start retries the shell', {
  skip: process.platform !== 'darwin',
}, async (t) => {
  const home = await mkdtemp(path.join(tmpdir(), 'boetho path-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const shell = path.join(home, 'shell')
  await writeFile(shell, `#!/bin/sh
if [ "$1" = -lic ]; then
  if [ ! -e "$HOME/probed" ]; then
    touch "$HOME/probed"
    exit 13
  fi
  printf 'BOETHO_PATH=%s\\n' "$HOME/custom:$PATH"
  exit 0
fi
exec /bin/sh "$@"
`, { mode: 0o700 })
  for (const dir of ['Library/pnpm', 'custom']) {
    const bin = path.join(home, dir)
    await mkdir(bin, { recursive: true })
    await writeFile(path.join(bin, 'boetho-test-pnpm'), `#!/bin/sh\necho "${dir}"\n`, { mode: 0o700 })
  }
  // A fresh main process starts with the same minimal PATH as a Finder launch.
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', `
    const { start, getStatus, getLogs } = require(process.argv[1])
    const root = process.env.HOME
    async function run(id) {
      await start({ id, path: root, command: 'boetho-test-pnpm --version', port: null }, root)
      while (['starting', 'running'].includes(getStatus()[id].status)) {
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      console.log(getLogs(id).find(line => line.stream === 'stdout')?.message)
    }
    run(1).then(() => run(2))
  `, require.resolve('../processes.cjs')], {
    env: { HOME: home, SHELL: shell, PATH: '/usr/bin:/bin' }, timeout: 12000,
  })
  assert.deepEqual(stdout.trim().split('\n'), ['Library/pnpm', 'custom'])
})

test('concurrent starts only let one application claim a configured port', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'boetho-runner-'))
  const listener = createServer()
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))

  await writeFile(path.join(root, 'keep-alive.cjs'), 'setInterval(() => {}, 1000)')
  const command = `"${process.execPath}" keep-alive.cjs`
  try {
    await Promise.all([
      start({ id: 1, path: root, command, port }, root),
      start({ id: 2, path: root, command, port }, root),
    ])
    assert.equal(getStatus()[1].status, 'starting')
    assert.equal(getStatus()[2].status, 'conflict')
    assert.equal(getStatus()[2].reason, 'reserved')
    assert.match(getLogs(2)[0].message, /reserved/)
    assert.equal(getLogs(2).length, 1)
  } finally {
    await stopAll()
    await rm(root, { recursive: true, force: true })
  }
})
