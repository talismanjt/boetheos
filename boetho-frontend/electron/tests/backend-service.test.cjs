const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { createBackendService, inspectFolder } = require('../backend-service.cjs')

function setup({ occupied = false, ready = false } = {}) {
  const launches = []
  let state
  let stops = 0
  const processes = {
    getStatus: () => state ? { 1: { status: state } } : {},
    getLogs: () => state === 'running' ? [{ stream: 'stdout', message: 'server ready' }] : [],
    async start(application, workspace) {
      launches.push({ application, workspace })
      state = 'running'
      occupied = true
      ready = true
    },
    async stop() {
      stops++
      occupied = false
      ready = false
      state = 'stopped'
    },
  }
  const service = createBackendService({
    processes,
    probe: async (_port, host) => host === '127.0.0.1' && occupied,
    fetch: async (url) => url.endsWith('/up')
      ? new Response('OK')
      : Response.json({ message: ready ? 'Unauthenticated.' : 'Wrong service.' }, { status: 401 }),
  })

  return { service, launches, stopCount: () => stops }
}

test('a verified external backend is usable and Boetho cannot stop it', async () => {
  const { service, launches, stopCount } = setup({ occupied: true, ready: true })
  assert.equal((await service.status()).state, 'external')
  assert.equal((await service.start()).state, 'external')
  assert.equal((await service.stop()).state, 'external')
  assert.equal(stopCount(), 0)
  assert.deepEqual(launches, [])
  assert.deepEqual(service.logs(), [])
})

test('a different listener on the service port is reported as a conflict', async () => {
  const { service, launches, stopCount } = setup({ occupied: true })
  assert.equal((await service.status()).state, 'conflict')
  assert.equal((await service.start()).state, 'conflict')
  assert.equal((await service.stop()).state, 'conflict')
  assert.equal(stopCount(), 0)
  assert.deepEqual(launches, [])
})

test('Boetho launches only a prepared backend and stops its own server', async (context) => {
  const temp = await fs.mkdtemp(path.join(tmpdir(), 'boetho backend '))
  context.after(() => fs.rm(temp, { recursive: true, force: true }))
  const folder = await fs.realpath(temp)
  const { service, launches, stopCount } = setup()
  await assert.rejects(inspectFolder(folder), /Boetho Laravel folder/)
  await fs.writeFile(path.join(folder, 'composer.json'), '{"name":"boetho/backend"}')
  await fs.writeFile(path.join(folder, 'artisan'), '')
  assert.equal(await inspectFolder(folder), folder)
  await assert.rejects(service.start(folder), /composer install/)
  await fs.mkdir(path.join(folder, 'vendor'))
  await fs.writeFile(path.join(folder, 'vendor/autoload.php'), '')
  await assert.rejects(service.start(folder), /configure .env/)
  await fs.writeFile(path.join(folder, '.env'), 'TEST_KEY=value')

  const results = await Promise.all([service.start(folder), service.start(folder)])
  assert.ok(results.every((result) => result.state === 'running' && result.folder === folder))
  assert.equal(launches.length, 1)
  assert.equal(launches[0].workspace, folder)
  assert.match(launches[0].application.command, /^php artisan serve --host=127\.0\.0\.1 --port=8090\b/)
  assert.equal(service.logs()[0].message, 'server ready')
  assert.equal((await service.stop()).state, 'stopped')
  assert.equal(stopCount(), 1)
})
