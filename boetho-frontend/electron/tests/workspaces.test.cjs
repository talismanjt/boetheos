const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { createServer } = require('node:net')
const path = require('node:path')
const { test } = require('node:test')
const { assertImportCommand, discover, inside, nextDevelopment, prepareApplications } = require('../workspaces.cjs')
const { portOpen } = require('../processes.cjs')

test('Next dev suggests a fixed port, preserves declared flags and leaves wrappers and previews alone', async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-next-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  for (const [manager, dev, command, port] of [
    ['npm', 'next dev --turbopack', 'npm run dev -- --port 3000', 3000],
    ['pnpm', 'next dev', 'pnpm run dev --port 3000', 3000],
    ['yarn', 'next dev -H localhost -p 4011', 'yarn run dev', 4011],
    ['bun', 'next dev --port=4022 --webpack', 'bun run dev', 4022],
    ['npm', 'next start', 'npm run dev', null],
    ['npm', 'next dev && node finish.js', 'npm run dev', null],
    ['pnpm', 'next dev ./other', 'pnpm run dev', null],
    ['pnpm', 'next dev --port $PORT', 'pnpm run dev', null],
  ]) {
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ packageManager: manager + '@1', scripts: { dev } }))
    const { applications: [app] } = await discover(root, { portIsBusy: async (value) => value === 3000 })
    assert.equal(app.command, command, dev)
    assert.equal(app.port, port, dev)
    assert.equal(app.portKind, port === 3000 ? 'next' : port ? 'fixed' : undefined)
    assert.equal(app.defaultPort, port ?? undefined)
    if (port === 3000) assert.match(app.conflict, /3000.*listening/)
    else assert.equal(app.conflict, undefined)
  }
})

test('Vite forwards strict mode to fixed scripts and generates editable strict ports for simple hosts', async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'boetheos-vite-')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  for (const [manager, dev, command, kind] of [
    ['npm', 'vite --port 4100', 'npm run dev -- --strictPort', 'fixed'],
    ['pnpm', 'vite dev --host=localhost --port="4100"', 'pnpm run dev --strictPort', 'fixed'],
    ['yarn', 'vite --host 127.0.0.1 --port=4100 --strictPort', 'yarn run dev', 'fixed'],
    ['bun', 'vite --strictPort --port 4100', 'bun run dev', 'fixed'],
    ['npm', 'vite --host 127.0.0.1', 'npm run dev -- --port 5174 --strictPort', 'vite'],
    ['pnpm', 'vite serve --host ::1', 'pnpm run dev --port 5174 --strictPort', 'vite'],
    ['yarn', 'vite --host=localhost', 'yarn run dev --port 5174 --strictPort', 'vite'],
    ['bun', 'vite --host --open', 'bun run dev --port 5174 --strictPort', 'vite'],
  ]) {
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ packageManager: `${manager}@1`, scripts: { dev } }))
    const { applications: [app] } = await discover(root, { reservedPorts: [4100, 5173] })
    assert.equal(app.command, command, dev)
    assert.equal(app.portKind, kind, dev)
    assert.equal(app.defaultPort, kind === 'fixed' ? 4100 : 5173)
    assert.equal(app.port, kind === 'fixed' ? 4100 : 5174)
    assert.equal(Boolean(app.conflict), kind === 'fixed')
    await assertImportCommand(root, app)
    await assert.rejects(assertImportCommand(root, { ...app, port: 6000 }), /startup command/)
    if (command.endsWith('--strictPort')) {
      await assert.rejects(assertImportCommand(root, { ...app, command: `${manager} run dev` }), /startup command/)
    }
  }
  for (const dev of ['vite preview', 'vite --host $HOST', 'vite --host localhost && node finish.js', 'vite --port $PORT']) {
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { dev } }))
    const { applications: [app] } = await discover(root)
    assert.equal(app.command, 'npm run dev', dev)
    assert.equal(app.portKind, undefined, dev)
  }
})

test('rescanning a Vite script preserves prior fixed, portless and generated rows without duplicating them', async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'boetheos-vite-rescan-')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  for (const [dev, command, port] of [
    ['vite --port 4100', 'npm run dev', 4100],
    ['vite --host 127.0.0.1', 'npm run dev', null],
    ['vite --host localhost', 'npm run dev -- --port 6500 --strictPort', 6500],
    ['vite --port 4100 --strictPort', 'npm run dev -- --strictPort', 4100],
  ]) {
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { dev } }))
    const saved = { id: 1, name: 'Original', path: root, command, port }
    const workspaces = [{ name: 'Demo', path: root, applications: [saved] }]
    const { applications: [fresh] } = await discover(root)
    const { applications: [rescan] } = await discover(root, { workspaces })
    assert.equal(rescan.command, command)
    assert.equal(rescan.port, port)
    assert.equal(rescan.conflict, undefined)
    const worker = { path: root, command: 'npm run worker', port: null }
    assert.deepEqual(await prepareApplications(workspaces, root, [fresh, worker], { importing: true }), [worker])
    assert.equal(saved.command, command)
    assert.equal(saved.port, port)
  }
})

test('review reads simple scripts without execution and respects the manifest boundary', async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-review-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const file = path.join(root, 'package.json')
  await fs.writeFile(file, JSON.stringify({ scripts: { dev: 'next dev --turbo', start: 'next start', worker: 'node worker.js' } }))
  assert.equal((await nextDevelopment(root, 'pnpm dev', 3020)).command, 'pnpm dev --port 3020')
  assert.equal((await nextDevelopment(root, 'npm run dev -- --port 3050')).port, 3050)
  assert.equal((await nextDevelopment(root, 'next dev --turbopack -p 3100')).port, 3100)
  for (const command of ['npm run start', 'yarn worker', 'npm run dev || true', 'pnpm run dev\nnext dev', 'next dev --port 0']) {
    assert.equal(await nextDevelopment(root, command), null, command)
  }
  await fs.writeFile(file, JSON.stringify({ scripts: { dev: 'next dev' }, padding: ' '.repeat(1024 * 1024) }))
  assert.equal(await nextDevelopment(root, 'pnpm run dev'), null)
  await fs.rename(file, path.join(root, 'external'))
  await fs.writeFile(path.join(root, 'external'), '{"scripts":{"dev":"next dev"}}')
  await fs.symlink('external', file, 'file')
  assert.equal(await nextDevelopment(root, 'pnpm run dev'), null)
})

test('serialized saves reuse Next dev on import and reject duplicate creates and partial edits across roots', async (t) => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'boetheos-saves-')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const web = path.join(root, 'web')
  await fs.mkdir(web)
  await fs.symlink(web, path.join(root, 'alias'), 'junction')
  await fs.writeFile(path.join(web, 'package.json'), '{"scripts":{"dev":"next dev","start":"next start"}}')
  const saved = { id: 1, name: 'Member portal', command: 'pnpm run dev', path: web, port: null }
  const worker = { id: 2, name: 'Worker', command: 'php artisan queue:listen', path: web, port: null }
  const workspaces = [{ id: 1, name: 'Parent', path: root, applications: [saved, worker] }]
  const candidate = { name: 'Web', path: path.join(root, 'alias'), command: 'npm run dev -- --port 3000', port: 3000 }
  const other = { ...candidate, path: web, command: 'pnpm run start', port: 3020 }
  const batch = await prepareApplications([], root, [candidate, { ...candidate, path: web }], { importing: true })
  assert.deepEqual(batch, [{ ...candidate, path: web }])
  assert.deepEqual(await prepareApplications(workspaces, root, [candidate, other], { importing: true }), [other])
  await assert.rejects(prepareApplications(workspaces, web, [{ ...candidate, path: web }]), /Member portal/)
  await assert.rejects(prepareApplications(workspaces, root, [{ command: 'pnpm dev' }], { editingId: 2 }), /Member portal/)
  assert.deepEqual(await prepareApplications(workspaces, root, [candidate], { editingId: 1 }), [{ ...candidate, path: web }])
  assert.deepEqual(await prepareApplications(workspaces, root, [{ name: 'Renamed' }], { editingId: 1 }), [{ name: 'Renamed' }])
  for (const port of [null, 3000, 3021]) {
    await assert.rejects(prepareApplications([], root, [{ ...candidate, command: 'npm run dev', port }]), /Review the Next.js/)
  }
  await assert.rejects(prepareApplications(workspaces, root, [{ port: 3000 }], { editingId: 1 }), /Review the Next.js/)
  await assert.rejects(prepareApplications([], root, [{ ...candidate, port: 3001 }]), /expected port 3000/)
  await fs.writeFile(path.join(web, 'package.json'), '{"scripts":{"dev":"next dev -p 3567"}}')
  const declared = { ...candidate, command: 'npm run dev', port: 3567 }
  assert.deepEqual(await prepareApplications([], root, [declared]), [{ ...declared, path: web }])
  await assert.rejects(prepareApplications([], root, [{ ...declared, port: 3000 }]), /expected port 3567/)
  assert.deepEqual(await prepareApplications(workspaces, root, [worker]), [worker])
  assert.equal(saved.port, null)
  assert.equal(saved.command, 'pnpm run dev')
})

test('review keeps both legacy rows and reserves only the configured port on rescan', async (t) => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'boetheos-review-pair-')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const web = path.join(root, 'a-web')
  const sibling = path.join(root, 'b-web')
  for (const folder of [web, sibling]) {
    await fs.mkdir(folder)
    await fs.writeFile(path.join(folder, 'package.json'), '{"scripts":{"dev":"next dev"}}')
  }
  const legacy = { id: 1, path: web, name: 'Legacy', command: 'npm run dev', port: null }
  const original = { ...legacy, id: 2, name: 'Original' }
  const catalog = [
    { name: 'Nested', path: web, applications: [legacy] },
    { name: 'Workspace', path: root, applications: [original] },
  ]
  const reviewed = { command: 'npm run dev -- --port 3080', port: 3080 }
  await assert.rejects(prepareApplications(catalog, root, [{ ...reviewed, path: web }]), /already saved/)
  assert.deepEqual(await prepareApplications(catalog, root, [reviewed], { editingId: 2 }), [reviewed])
  assert.equal(legacy.port, null)
  assert.equal(original.port, null)
  catalog[1].applications[0] = { ...original, ...reviewed }
  await assert.rejects(prepareApplications(catalog, web, [
    { command: 'npm run dev -- --port 3081', port: 3081 },
  ], { editingId: 1 }), /Original/)
  const { applications: [saved, other] } = await discover(root, { workspaces: catalog, reservedPorts: [3080] })
  assert.equal(saved.savedNext.id, 2)
  assert.equal(saved.savedNext.port, 3080)
  assert.equal(saved.savedNext.command, reviewed.command)
  assert.equal(other.port, 3000)
  assert.equal(other.conflict, undefined)
})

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

  const { applications } = await discover(root, { portIsBusy: async port => port === 8000 })
  const frontendService = applications.find(({ name }) => name === 'Frontend')
  assert.equal(frontendService.command, 'npm run dev -- --port 5173 --strictPort')
  assert.equal(frontendService.portKind, 'vite')
  assert.equal(frontendService.defaultPort, 5173)
  const backends = applications.filter(({ name }) => name.endsWith('Backend'))
  assert.deepEqual(backends.map(({ port }) => port), [8001, 8002])
  assert.ok(backends.every(app => app.portKind === 'laravel' && app.defaultPort === 8000))
  const reverb = applications.filter(({ name }) => name.endsWith('Reverb'))
  assert.deepEqual(reverb.map(({ port }) => port), [9005, 9006])
  assert.ok(reverb.every(app => app.portKind === 'reverb' && app.defaultPort === 9005))
  assert.ok(reverb.every(({ command, port }) => command.endsWith(`--port=${port}`)))
  const queues = applications.filter(({ name }) => name.endsWith('Queue Worker'))
  assert.equal(queues.length, 2)
  assert.ok(queues.every(({ port, command }) => port === null && command.includes('queue:listen')))
  assert.ok(queues.every(app => app.portKind === undefined && app.defaultPort === undefined))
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
  assert.equal(applications[0].defaultPort, 5173)
  assert.match(applications[0].command, /--port 5176 --strictPort$/)
  assert.equal(applications[1].portKind, 'fixed')
  assert.equal(applications[1].defaultPort, 5175)
  assert.equal(applications[1].conflict, undefined)
  assert.match(applications[2].conflict, /another service/)
  assert.match(applications[3].conflict, /already listening/)
})

test('discovery ignores unsafe or ambiguous Reverb hints without returning environment content', async t => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-reverb-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.writeFile(path.join(root, 'artisan'), '')
  await fs.writeFile(path.join(root, 'composer.json'), JSON.stringify({
    require: { 'laravel/framework': '^13', 'laravel/reverb': '^1' },
  }))
  const env = path.join(root, '.env')
  const hint = 'REVERB_SERVER_PORT=9010\nPRIVATE=never-disclose\n'
  async function fallback() {
    const result = await discover(root)
    assert.equal(result.applications.find(app => app.portKind === 'reverb').defaultPort, 8080)
    assert.doesNotMatch(JSON.stringify(result), /never-disclose/)
  }
  for (const content of [
    hint + 'export REVERB_SERVER_PORT=9011', hint + ' '.repeat(256 * 1024),
    hint + '\0', Buffer.concat([Buffer.from(hint), Buffer.from([0xff])]),
  ]) {
    await fs.writeFile(env, content)
    await fallback()
  }
  await fs.writeFile(env, hint)
  const other = path.join(root, 'other')
  await fs.link(env, other)
  await fallback()
  await fs.unlink(env)
  await fs.symlink(other, env, 'file')
  await fallback()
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
