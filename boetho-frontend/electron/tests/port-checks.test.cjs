const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const net = require('node:net')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { checkPort, reviewPorts, assertImportPorts } = require('../port-checks.cjs')
const { discover, prepareApplications } = require('../workspaces.cjs')

async function listen(t, host = '127.0.0.1', port = 0) {
  const server = net.createServer(socket => socket.destroy())
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host, port, ipv6Only: host === '::1' }, resolve)
  })
  const close = () => new Promise(resolve => server.listening ? server.close(resolve) : resolve())
  t.after(close)
  return { port: server.address().port, close }
}

async function project(t, dev) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'boetheos-port-')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  if (dev) await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { dev } }))
  return root
}

test('both loopbacks must be free and probes release their listeners', async t => {
  const v4 = await listen(t)
  assert.equal(await checkPort(v4.port), 'busy')
  await v4.close()
  assert.equal(await checkPort(v4.port), 'free')
  const v6 = await listen(t, '::1', v4.port)
  assert.equal(await checkPort(v6.port), 'busy')
  assert.deepEqual(await reviewPorts({ ports: [v6.port] }), [{ port: v6.port, state: 'busy' }])
  await v6.close()
  assert.deepEqual(await reviewPorts({ ports: [v4.port, v4.port] }), Array(2).fill({ port: v4.port, state: 'free' }))
  await listen(t, '127.0.0.1', v4.port)
})

test('bind failures other than an occupied port stay unverified', async t => {
  const { port, close } = await listen(t)
  await close()
  const bind = net.Server.prototype.listen
  t.mock.method(net.Server.prototype, 'listen', function (options, callback) {
    if (options.host !== '::1') return bind.call(this, options, callback)
    process.nextTick(() => this.emit('error', Object.assign(new Error(), { code: 'EACCES' })))
    return this
  })
  assert.equal(await checkPort(port), 'unknown')
  assert.deepEqual(await reviewPorts({ ports: [port] }), [{ port, state: 'unknown' }])
  const root = await project(t, `node serve.js --port ${port}`)
  await assert.rejects(assertImportPorts({ root, applications: (await discover(root)).applications }), /could not be verified/)
})

test('reviews distinguish selections, saved services, and reservations without probing them', async () => {
  const workspaces = [{ name: 'Other', applications: [
    { id: 6, name: 'Saved', port: 3001 }, { id: 7, name: 'Editing', port: 3002 },
  ] }]
  const results = await reviewPorts({
    ports: [3000, 3001, 3002], selected: [3000], workspaces, excludeId: 7, reserved: () => true,
  })
  assert.deepEqual(results, [
    { port: 3000, state: 'selected' },
    { port: 3001, state: 'assigned', owner: 'Other · Saved' },
    { port: 3002, state: 'reserved' },
  ])
})

test('candidate and selection bounds reject malformed batches before probing', async () => {
  for (const bad of [0, -1, 1.5, 65536, Infinity, NaN, '3000', null]) {
    assert.equal(await checkPort(bad), 'unknown')
    await assert.rejects(reviewPorts({ ports: [bad] }), /between/)
    await assert.rejects(reviewPorts({ ports: [3000], selected: [bad] }), /between/)
  }
  await assert.rejects(reviewPorts({ ports: Array(13).fill(3001) }), /at most 12/)
  await assert.rejects(reviewPorts({ ports: [3001], selected: Array(2001).fill(3000) }), /at most 2000/)
  await assert.rejects(reviewPorts({ ports: '3000' }), /at most/)
  await assert.rejects(reviewPorts({ ports: new Array(1) }), /between/)
  const ports = Array(12).fill(65535)
  const selected = Array(2000).fill(65535)
  assert.equal((await reviewPorts({ ports, selected })).length, 12)
})

test('serialized import detects a port takeover, updated script and all conflicting owners', async t => {
  const root = await project(t, 'vite')
  const { port, close } = await listen(t)
  await close()
  const app = { name: 'Web', path: root, command: `npm run dev -- --port ${port} --strictPort`, port }
  const applications = await prepareApplications([], root, [app], { importing: true })
  await assertImportPorts({ root, applications })
  await assert.rejects(assertImportPorts({ root, applications, reserved: () => true }), /Web.*reserved/)
  const workspaces = [{ path: path.dirname(root), name: 'Other', applications: [{ ...app, name: 'Sibling' }] }]
  await assert.rejects(assertImportPorts({ root, applications, workspaces }), /Web.*Other.*Sibling/)

  const takeover = await listen(t, '::1', port)
  await assert.rejects(assertImportPorts({ root, applications }), new RegExp(`${port}.*Web.*in use`))
  await takeover.close()
  await assert.rejects(assertImportPorts({ root, applications: [{ ...app, command: `npm run dev -- --port ${port}` }] }), /startup command/)
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { dev: `vite --port ${port}` } }))
  await assert.rejects(assertImportPorts({ root, applications }), /startup command/)
  const fixed = { ...app, command: 'npm run dev -- --strictPort' }
  await assertImportPorts({ root, applications: [fixed] })
  for (const wrong of [null, port === 65535 ? 65534 : port + 1]) {
    await assert.rejects(assertImportPorts({ root, applications: [{ ...fixed, port: wrong }] }), /startup command/)
  }
})

test('Next.js port edits must match the current script and generated command', async t => {
  const root = await project(t, 'next dev --turbo')
  const { port, close } = await listen(t)
  await close()
  const app = { name: 'Web', path: root, command: `npm run dev -- --port ${port}`, port }
  await assertImportPorts({ root, applications: [app] })
  await assert.rejects(assertImportPorts({ root, applications: [{ ...app, port: null }] }), /startup command/)
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { dev: `next dev -p ${port}` } }))
  await assert.rejects(assertImportPorts({ root, applications: [app] }), /startup command/)
  await assertImportPorts({ root, applications: [{ ...app, command: 'npm run dev' }] })
})

test('rescans reuse normalized saved commands while fresh Laravel services and workers stay independent', async t => {
  const root = await project(t, 'vite')
  await fs.writeFile(path.join(root, 'artisan'), '')
  await fs.writeFile(path.join(root, 'composer.json'), JSON.stringify({
    require: { 'laravel/framework': '^13', 'laravel/reverb': '^1' },
  }))
  const { applications } = await discover(root)
  const workspaces = [{ path: root, name: 'Demo', applications }]
  const rescan = await discover(root, { reservedPorts: applications.map(app => app.port) })
  await assertImportPorts({ root, workspaces, applications: rescan.applications, reserved: () => true })
  const [api, reverb, worker, vite] = applications
  await assertImportPorts({ root, applications: [worker] })
  for (const app of [api, reverb, worker, vite]) {
    await assert.rejects(assertImportPorts({ root, applications: [{ ...app, port: 11111 }] }), /startup command/)
  }
  const conflict = { ...reverb, port: api.port, command: reverb.command.replace(/=\d+$/, `=${api.port}`) }
  await assert.rejects(assertImportPorts({ root, applications: [api, conflict] }), /8000.*selected for both/)
  await assert.rejects(assertImportPorts({ root, applications: [{ ...api, path: path.dirname(root) }] }), /inside/)
})
