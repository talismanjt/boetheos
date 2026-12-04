const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { discover } = require('../workspaces.cjs')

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
