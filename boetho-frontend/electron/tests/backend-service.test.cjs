const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs/promises')
const { createServer } = require('node:net')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { createBackendService, findBackendFolder, inspectFolder } = require('../backend-service.cjs')
const { probe } = require('../processes.cjs')

async function fixture(context) {
  const temp = await fs.mkdtemp(path.join(tmpdir(), 'boetheos backend '))
  context.after(() => fs.rm(temp, { recursive: true, force: true }))
  return fs.realpath(temp)
}

async function manifest(folder) {
  await fs.writeFile(path.join(folder, 'composer.json'), '{"name":"boetho/backend"}')
  await fs.writeFile(path.join(folder, 'artisan'), '')
}

test('an older backend folder can be located and reports missing dependencies', async (context) => {
  const folder = await fixture(context)
  const service = createBackendService()
  await assert.rejects(inspectFolder(folder), /Boetheos Laravel folder/)
  await manifest(folder)
  assert.equal(await findBackendFolder([null, 'invalid', folder]), folder)
  assert.equal((await service.start(folder)).state, 'failed')
  await assert.rejects(service.endpoint(), /composer install/)
})

const hasPhp = spawnSync('php', ['--version'], { stdio: 'ignore' }).status === 0
test('owned PHP skips occupied ports, verifies the private desktop request, and releases its port', {
  skip: !hasPhp && 'PHP CLI is needed for the lifecycle integration test.',
}, async (context) => {
  const folder = await fixture(context)
  await manifest(folder)
  await fs.mkdir(path.join(folder, 'vendor'))
  await fs.writeFile(path.join(folder, 'vendor/autoload.php'), '')
  await fs.mkdir(path.join(folder, 'public'))
  await fs.writeFile(path.join(folder, 'public/index.php'), `<?php
echo ($_SERVER['BOETHEOS_DESKTOP_VERIFIED'] ?? '') === '1' && !isset($_SERVER['HTTP_X_BOETHEOS_DESKTOP_KEY']) ? 'ready' : 'missing';`)
  const envPath = path.join(folder, '.env')
  await fs.writeFile(envPath, 'APP_PORT=8090\n')

  const occupied = createServer()
  await new Promise((resolve) => occupied.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => occupied.close(resolve)))
  const other = createServer()
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve))
  const { port } = other.address()
  await new Promise((resolve) => other.close(resolve))

  const forbidden = 8443
  const candidates = [forbidden, occupied.address().port, port]
  const service = createBackendService({ allocate: async () => candidates.shift() })
  context.after(() => service.stop())
  const results = await Promise.all([service.start(folder, [forbidden]), service.start(folder, [forbidden])])
  assert.ok(results.every((result) => result.state === 'running' && result.folder === folder), JSON.stringify(results))
  assert.equal(service.port(), port)
  const endpoint = await service.endpoint()
  const route = endpoint.origin + '/api/workspaces'
  const unauthenticated = await fetch(route, { headers: { 'Boetheos-Desktop-Verified': '1' } })
  assert.equal(unauthenticated.status, 404)
  await unauthenticated.body.cancel()
  const authenticated = await fetch(route, { headers: endpoint.headers })
  assert.equal(await authenticated.text(), 'ready')
  assert.equal(await fs.readFile(envPath, 'utf8'), 'APP_PORT=8090\n')
  assert.equal((await service.stop()).state, 'stopped')
  assert.equal(await probe(port, '127.0.0.1'), false)
  assert.equal(await probe(occupied.address().port, '127.0.0.1'), true)
})

test('workspace migration runs before starting the API and uses a persistent database path', {
  skip: !hasPhp && 'PHP CLI is needed for the migration integration test.',
}, async (context) => {
  const folder = await fixture(context)
  await manifest(folder)
  const database = path.join(folder, 'local catalog.sqlite')
  await fs.mkdir(path.join(folder, 'vendor'))
  await fs.writeFile(path.join(folder, 'vendor/autoload.php'), '')
  await fs.mkdir(path.join(folder, 'public'))
  await fs.writeFile(path.join(folder, '.env'), '')
  await fs.writeFile(path.join(folder, 'artisan'), `<?php
if ($argv !== ['artisan', 'migrate', '--force', '--no-interaction']) exit(1);
file_put_contents(getenv('BOETHEOS_LOCAL_DB'), 'prepared');`)
  await fs.writeFile(path.join(folder, 'public/index.php'), `<?php
if (file_get_contents(getenv('BOETHEOS_LOCAL_DB')) !== 'prepared') http_response_code(500);`)
  const service = createBackendService({ localDatabase: database })
  context.after(() => service.stop())
  assert.equal((await service.start(folder)).state, 'running')
  assert.equal(await fs.readFile(database, 'utf8'), 'prepared')
  assert.ok(service.logs().some(({ message }) => message.includes('PHP database migration')))
})
