const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { createServer } = require('node:net')
const path = require('node:path')
const { test } = require('node:test')
const { discover, inside } = require('../workspaces.cjs')
const { portOpen } = require('../processes.cjs')

test('discovery labels frontend and backend services and allocates distinct listening ports', async (context) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-discovery-'))
  context.after(() => fs.rm(root, { recursive: true, force: true }))
  const frontend = path.join(root, 'front-end')
  const backend = path.join(root, 'back-end')
  const sibling = path.join(root, 'services')
  await Promise.all([frontend, backend, sibling].map((directory) => fs.mkdir(directory)))
  const composer = {
    name: 'workspace/billing',
    require: { 'laravel/framework': '^13', 'laravel/reverb': '^1' },
    scripts: { dev: ['php artisan queue:listen'] },
  }
  await fs.writeFile(path.join(frontend, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }))
  for (const directory of [backend, sibling]) {
    await fs.writeFile(path.join(directory, 'composer.json'), JSON.stringify(composer))
    await fs.writeFile(path.join(directory, 'artisan'), '')
    await fs.writeFile(path.join(directory, '.env'), 'REVERB_SERVER_PORT=9005\n')
  }

  const { applications } = await discover(root)
  const frontendService = applications.find(({ name }) => name === 'Frontend')
  assert.equal(frontendService.command, 'npm run dev -- --port 5173 --strictPort')
  assert.equal(applications.filter(({ name }) => name.endsWith('Backend')).length, 2)
  const reverb = applications.filter(({ name }) => name.endsWith('Reverb'))
  assert.deepEqual(reverb.map(({ port }) => port), [9005, 9006])
  assert.ok(reverb.every(({ command, port }) => command.endsWith(`--port=${port}`)))
  const queues = applications.filter(({ name }) => name.endsWith('Queue Worker'))
  assert.equal(queues.length, 2)
  assert.ok(queues.every(({ port, command }) => port === null && command.includes('queue:listen')))
  const ports = applications.map(({ port }) => port).filter(Boolean)
  assert.equal(new Set(ports).size, ports.length)
})

test('scan flags fixed conflicts and moves generated ports around registered and listening services', async (context) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-port-discovery-'))
  context.after(() => fs.rm(root, { recursive: true, force: true }))
  const listener = createServer()
  await new Promise((resolve, reject) => listener.listen(0, '127.0.0.1', resolve).once('error', reject))
  context.after(() => listener.close())
  const busyPort = listener.address().port
  for (const [folder, command] of [['a-vite', 'vite'], ['b-fixed', 'node serve.js --port 5175'], ['c-fixed', 'node serve.js --port 5175'], ['d-busy', `node serve.js --port ${busyPort}`]]) {
    const project = path.join(root, folder)
    await fs.mkdir(project)
    await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ scripts: { dev: command } }))
  }

  const { applications } = await discover(root, { reservedPorts: [5173, 5174], portIsBusy: (port) => port === busyPort && portOpen(port) })
  assert.equal(applications[0].port, 5176)
  assert.match(applications[0].command, /--port 5176 --strictPort$/)
  assert.equal(applications[1].conflict, undefined)
  assert.match(applications[2].conflict, /another service/)
  assert.match(applications[3].conflict, /already listening/)
})

test('scan skips linked folders and manifests, and refuses project paths outside the selected root', async (context) => {
  const parent = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-scan-boundary-'))
  context.after(() => fs.rm(parent, { recursive: true, force: true }))
  const root = path.join(parent, 'work')
  const sibling = path.join(parent, 'work-other')
  await Promise.all([fs.mkdir(root), fs.mkdir(sibling)])
  await fs.writeFile(path.join(sibling, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }))
  await fs.symlink(sibling, path.join(root, 'external'), 'junction')
  await fs.symlink(path.join(sibling, 'package.json'), path.join(root, 'package.json'), 'file')

  assert.deepEqual((await discover(root)).applications, [])
  await assert.rejects(inside(root, path.join(root, 'external')), /inside the selected workspace/)
  await assert.rejects(inside(root, sibling), /inside the selected workspace/)
})
