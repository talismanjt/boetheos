const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { createServer } = require('node:net')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { setImmediate: tick, setTimeout: delay } = require('node:timers/promises')
const { test } = require('node:test')
const { makeRunner, makeWorkspaceLifecycle, probe } = require('../processes.cjs')

test('overlapping roots, old portless IDs and restarts share one Next server without blocking other processes', async (t) => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'boetheos-next-run-')))
  const runner = makeRunner()
  const lifecycle = makeWorkspaceLifecycle(runner)
  t.after(async () => {
    await runner.stopAll()
    await fs.rm(root, { recursive: true, force: true })
  })
  const web = path.join(root, 'web')
  const other = path.join(root, 'other')
  const sockets = [createServer(), createServer()]
  await Promise.all(sockets.map(s => new Promise(resolve => s.listen(0, '127.0.0.1', resolve))))
  for (const [index, folder] of [web, other].entries()) {
    const port = sockets[index].address().port
    const bin = path.join(folder, 'node_modules', '.bin')
    await fs.mkdir(bin, { recursive: true })
    await fs.writeFile(path.join(folder, 'package.json'), JSON.stringify({
      scripts: { dev: `next dev --turbopack --port ${port}`, start: 'next start' },
    }))
    await fs.writeFile(path.join(folder, 'fixture.cjs'), `
      if (process.argv[2] === 'dev') {
        require('node:fs').appendFileSync('launches', 'dev\\n')
        process.on('SIGTERM', () => setTimeout(() => process.exit(), 350))
        require('node:net').createServer().listen(${port}, '127.0.0.1')
      }
      setInterval(() => {}, 1000)
    `)
    await fs.writeFile(path.join(bin, 'next'), '#!/bin/sh\nexec node fixture.cjs "$@"\n', { mode: 0o700 })
    await fs.writeFile(path.join(bin, 'next.cmd'), '@node fixture.cjs %*\r\n')
  }
  await Promise.all(sockets.map(s => new Promise(resolve => s.close(resolve))))
  await fs.symlink(web, path.join(root, 'alias'), 'junction')
  function launch(id, folder, command = 'npm run dev', base = root) {
    const app = { id, name: 'Service ' + id, path: folder, command, port: null }
    return lifecycle.start({ id: base === root ? 1 : 2, path: base }, app, () => runner.start(app, base))
  }
  const waitFor = async (predicate) => {
    const end = Date.now() + 10000
    while (!predicate() && Date.now() < end) await delay(25)
    assert.ok(predicate(), JSON.stringify(runner.getStatus()))
  }
  await Promise.all([
    launch(1, path.join(root, 'alias')), launch(1, path.join(root, 'alias')),
    launch(2, web, 'npm run dev', web), launch(3, other), launch(4, web, 'npm run start'),
    launch(5, web, 'node fixture.cjs worker'), launch(6, web, 'node fixture.cjs worker'),
  ])
  const owner = runner.isActive(1) ? 1 : 2
  const duplicate = 3 - owner
  assert.equal(runner.getStatus()[duplicate].reason, 'duplicate')
  assert.equal(runner.getStatus()[duplicate].ownerId, owner)
  await waitFor(() => [owner, 3, 4, 5, 6].every(id => runner.getStatus()[id].status === 'running'))
  assert.equal(await fs.readFile(path.join(web, 'launches'), 'utf8'), 'dev\n')
  assert.equal(runner.getStatus()[5].port, null)
  assert.ok(runner.getStatus()[owner].port)
  await runner.start({ id: 8, path: web, command: 'npm run dev', port: runner.getStatus()[owner].port }, root)
  assert.equal(runner.getStatus()[8].reason, 'duplicate')
  assert.equal(runner.getStatus()[8].ownerId, owner)
  await lifecycle.switchRepository(cwd => cwd === web, async () => ({ output: 'Switched' }))
  await waitFor(() => runner.getStatus()[owner].status === 'running')
  assert.equal(await fs.readFile(path.join(web, 'launches'), 'utf8'), 'dev\ndev\n')
  const stopping = lifecycle.stop(owner)
  await tick()
  await launch(7, web)
  assert.equal(runner.getStatus()[7].reason, 'duplicate')
  await stopping
  assert.equal(runner.getStatus()[7].status, 'stopped')
  await launch(owner, web, 'node fixture.cjs worker', owner === 2 ? web : root)
  assert.equal(runner.getStatus()[7].status, 'stopped', 'a different process with the same ID must not revive stale conflicts')
  await launch(7, web)
  assert.equal(runner.getStatus()[7].status, 'starting')
  await lifecycle.stop(7)
  assert.equal(runner.isActive(7), false)
  assert.equal(runner.isActive(3), true)
})

test('workspace removal waits for pending starts and blocks new starts only in its own workspace', async () => {
  const workspace = { id: 1, path: '/work' }
  const other = { id: 2, path: '/work' }
  const service = { id: 10, name: 'Web server' }
  const launch = Promise.withResolvers()
  const events = []
  const lifecycle = makeWorkspaceLifecycle({ stop: async (id) => events.push('stop ' + id), isActive: () => true })
  const pending = lifecycle.start(workspace, service, () => launch.promise)
  const removal = lifecycle.remove(async () => workspace, async () => events.push('delete workspace'))
  await tick()

  assert.deepEqual(events, [])
  await assert.rejects(lifecycle.start(workspace, { id: 11 }, () => assert.fail('launch during removal')), /being removed/)
  await lifecycle.start(other, { id: 12 }, () => events.push('start other workspace'))
  launch.resolve()
  await Promise.all([pending, removal])
  assert.deepEqual(events, ['start other workspace', 'stop 10', 'delete workspace'])
})

test('workspace removal requires authorization and preserves the record when shutdown fails', async () => {
  const workspace = { id: 1, path: '/work' }
  const service = { id: 10, name: 'Web server' }
  let stopCount = 0
  let deleted = 0
  const lifecycle = makeWorkspaceLifecycle({
    isActive: () => true,
    stop: async () => {
      stopCount++
      if (stopCount === 1) throw new Error('Shutdown failed')
    },
  })
  const commit = async () => deleted++
  await lifecycle.start(workspace, service, async () => {})
  await assert.rejects(lifecycle.remove(async () => { throw new Error('Unauthenticated') }, commit), /Unauthenticated/)
  await assert.rejects(lifecycle.remove(async () => null, commit), /unavailable/)
  assert.equal(stopCount, 0)
  await assert.rejects(lifecycle.remove(async () => workspace, commit), /Could not stop Web server/)
  assert.equal(deleted, 0)
  await lifecycle.remove(async () => workspace, commit)
  assert.equal(stopCount, 2)
  assert.equal(deleted, 1)
})

test('service deletion waits for a pending launch and excludes new starts through commit', async () => {
  const workspace = { id: 1, path: '/work' }
  const service = { id: 10, name: 'Web server' }
  const launch = Promise.withResolvers()
  const deleted = Promise.withResolvers()
  const events = []
  const lifecycle = makeWorkspaceLifecycle({
    stop: async (id) => events.push(`stop ${id}`),
    isActive: () => true,
    getWorkingDirectory: () => assert.fail('deleted service was kept in the lifecycle'),
    getStatus: () => ({}),
  })

  const starting = lifecycle.start(workspace, service, () => launch.promise)
  const removing = lifecycle.removeService(service.id, async () => {
    events.push('commit deletion')
    await deleted.promise
  })
  await tick()
  assert.deepEqual(events, [])
  launch.resolve()
  await starting
  await tick()
  assert.deepEqual(events, ['stop 10', 'commit deletion'])
  await assert.rejects(lifecycle.start(workspace, service, () => assert.fail('launch during deletion')), /being removed/)
  deleted.resolve()
  await removing
  await lifecycle.switchRepository(() => true, async () => ({ output: 'Switched' }))
})

test('workspace removal releases child-process listeners before committing and leaves other workspace services running', async (context) => {
  const temporary = await fs.mkdtemp(path.join(tmpdir(), 'boetheos-workspace-removal-'))
  const root = await fs.realpath(temporary)
  const runner = makeRunner()
  const lifecycle = makeWorkspaceLifecycle(runner)
  context.after(async () => {
    await runner.stopAll()
    await fs.rm(temporary, { recursive: true, force: true })
  })
  await fs.writeFile(path.join(root, 'parent.cjs'), `
    const { spawn } = require('node:child_process')
    spawn(process.execPath, ['listener.cjs', process.argv[2]], { stdio: 'inherit' })
    setInterval(() => {}, 1000)
  `)
  await fs.writeFile(path.join(root, 'listener.cjs'), `
    process.on('SIGTERM', () => {})
    require('node:net').createServer().listen(Number(process.argv[2]), '127.0.0.1')
  `)

  const sockets = [createServer(), createServer()]
  await Promise.all(sockets.map((socket) => new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve))))
  const [port, otherPort] = sockets.map((socket) => socket.address().port)
  await Promise.all(sockets.map((socket) => new Promise((resolve) => socket.close(resolve))))
  const workspace = { id: 1, path: root }
  const other = { id: 2, path: root }
  function launch(target, id, listeningPort) {
    const service = { id, name: 'Local server', path: root, command: 'start local fixture', port: listeningPort }
    return lifecycle.start(target, service, () => runner.startExecutable(service, root, {
      file: process.execPath, args: ['parent.cjs', String(listeningPort)],
    }))
  }
  await Promise.all([launch(workspace, 10, port), launch(other, 11, otherPort)])
  const deadline = Date.now() + 4_000
  while (!(await probe(port, '127.0.0.1') && await probe(otherPort, '127.0.0.1')) && Date.now() < deadline) {
    await delay(25)
  }
  assert.equal(await probe(port, '127.0.0.1'), true)
  assert.equal(await probe(otherPort, '127.0.0.1'), true)

  await lifecycle.remove(async () => workspace, async () => {
    assert.equal(await probe(port, '127.0.0.1'), false)
    assert.equal(await probe(otherPort, '127.0.0.1'), true)
    assert.equal((await fs.stat(path.join(root, 'listener.cjs'))).isFile(), true)
  })
})
