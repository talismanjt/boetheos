const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { getGitSnapshot, runGitAction } = require('../git-workflow.cjs')
const { createMigrationSettings } = require('../migration-settings.cjs')
const { createMigrationStarts } = require('../migration-starts.cjs')
const { makeRunner, makeWorkspaceLifecycle } = require('../processes.cjs')

async function fixture(t, execute) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'migration-starts-')))
  const root = path.join(dir, 'api')
  const file = path.join(dir, 'settings.json')
  const catalog = path.join(dir, 'catalog.sqlite')
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' })
  const runner = makeRunner({ portCheck: async () => 'free' })
  const lifecycle = makeWorkspaceLifecycle(runner)
  t.after(async () => {
    await lifecycle.cancelStarts()
    await runner.stopAll()
    await fs.rm(dir, { recursive: true, force: true })
  })
  await fs.mkdir(root)
  git('init', '-b', 'main')
  git('config', 'user.name', 'Fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  await fs.writeFile(path.join(root, 'composer.json'), '{"require":{"laravel/framework":"*"}}')
  await fs.writeFile(path.join(root, '.gitignore'), '.env\n*.sqlite\nevents\nfail\n')
  await fs.writeFile(path.join(root, '.env'), 'APP_ENV=local\nDB_CONNECTION=sqlite\nDB_DATABASE=test.sqlite\n')
  await fs.writeFile(path.join(root, 'test.sqlite'), '')
  await fs.writeFile(path.join(root, 'artisan'), `<?php
file_put_contents('events', $argv[1].":".trim(file_get_contents('branch'))."\\n", FILE_APPEND | LOCK_EX);
if ($argv[1] === 'migrate') {
    fwrite(STDERR, 'SENSITIVE_OUTPUT');
    exit(file_exists('fail') ? 1 : 0);
}
sleep(60);
`)
  await fs.writeFile(path.join(root, 'branch'), 'A')
  git('add', '.')
  git('commit', '-m', 'A')
  git('switch', '-c', 'other')
  await fs.writeFile(path.join(root, 'branch'), 'B')
  git('commit', '-am', 'B')
  git('switch', 'main')
  const settings = createMigrationSettings(file, catalog, () => true)
  const starts = createMigrationStarts({ settings, processes: runner, current: () => true, execute })
  function service(id, command, port) {
    const app = { id, name: `App ${id}`, path: root, port, command }
    const launch = guard => lifecycle.start({ id: 3, path: root }, app,
      (_, hook) => runner.start(app, root, hook), guard)
    return { app, workspaceId: 3, root, launch }
  }
  const server = service(1, 'php artisan serve --host=127.0.0.1 --port=8231', 8231)
  const worker = service(2, 'php artisan queue:work --no-interaction', null)
  const reverb = service(3, 'php artisan reverb:start --host=127.0.0.1 --port=8193', 8193)
  const other = service(4, 'php artisan serve --host=127.0.0.1 --port=8232', 8232)
  return { settings, server, worker, reverb, other, file, catalog, root, starts, runner, lifecycle }
}

test('preferences default off, bind to saved identity, survive relaunch and require fresh target consent', async t => {
  const { settings, file, catalog, root, server, worker } = await fixture(t)
  assert.deepEqual(await settings.list([server, worker]), [{ id: 1, start: false, git: false, review: false }])
  const preview = await settings.preview([server])
  await assert.rejects(settings.set(server, 1, false))
  await settings.set(server, true, true)
  const reloaded = createMigrationSettings(file, catalog, () => false)
  assert.deepEqual(await reloaded.list([server]), [{ id: 1, start: true, git: true, review: false }])
  assert.notEqual((await reloaded.preview([server])).migrationRevision, preview.migrationRevision)
  assert.equal(reloaded.get({ ...server, workspaceId: 5 }), undefined)
  assert.equal(reloaded.get({ ...server, app: { ...server.app, command: 'anything' } }), undefined)
  assert.doesNotMatch(await fs.readFile(file, 'utf8'), /test.sqlite|DB_|api|artisan/)
  await fs.appendFile(path.join(root, '.env'), '# edited\n')
  assert.equal((await reloaded.list([server]))[0].review, true)
  await assert.rejects(reloaded.set(server, true, true), /unchanged/)
  await reloaded.set(server, false, false)
  assert.equal(reloaded.get(server), undefined)
  await assert.rejects(fs.access(path.join(root, 'events')))
  await fs.writeFile(file, '[{"start":"false"}]')
  await assert.rejects(createMigrationSettings(file, catalog).ready(), /migration settings/)
})

test('unreadable settings pause the backend and workers, allow unrelated launches and recover after repair', async t => {
  const { starts, settings, server, worker, file, root, runner } = await fixture(t)
  await fs.writeFile(file, 'invalid')
  let launched = 0
  const frontend = { ...server, app: { id: 5, path: root, command: 'npm run dev', port: 3200 },
    launch: async () => { launched++ } }
  const results = await starts.startGroup([server, worker, frontend])
  assert.match(results[0].reason.message, /migration settings/)
  assert.equal(runner.getStatus()[2].reason, 'migration')
  assert.equal(launched, 1)
  assert.deepEqual((await settings.preview([frontend])).migrations, [])
  await assert.rejects(fs.access(path.join(root, 'events')))
  await fs.writeFile(file, '[]')
  await starts.startGroup([server])
  assert.ok(runner.isActive(1))
})

test('overlapping starts share a run, an active start is inert and the next launch migrates again', async t => {
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  let runs = 0
  const { settings, starts, server, runner, lifecycle } = await fixture(t, async () => {
    runs++
    entered.resolve()
    await release.promise
  })
  await settings.set(server, true, false)
  const first = starts.startGroup([server])
  await entered.promise
  const joined = Promise.withResolvers()
  const second = starts.startGroup([{ ...server, launch(guard) {
    joined.resolve()
    return server.launch(guard)
  } }])
  await joined.promise
  release.resolve()
  await Promise.all([first, second])
  assert.ok(runner.isActive(1))
  await starts.startGroup([server])
  assert.equal(runs, 1)
  await lifecycle.stop(1)
  await starts.startGroup([server])
  assert.equal(runs, 2)
})

test('a reviewed port takes precedence over a legacy alias without delaying unrelated workers', async t => {
  const { root, starts } = await fixture(t)
  const pending = Promise.withResolvers()
  const attempts = []
  const alias = path.join(root, 'alias')
  await fs.symlink(root, alias, 'junction')
  const entry = (id, folder, port = null) => ({
    workspaceId: 3, root, app: { id, path: folder, port, command: 'npm run dev' },
    launch: async () => {
      attempts.push(id)
      if (id === 3) await pending.promise
    },
  })
  const sibling = path.join(root, 'sibling')
  await fs.mkdir(sibling)
  const results = starts.startGroup([entry(1, alias), entry(2, sibling), entry(3, root, 3200), entry(4, sibling)])
  await t.waitFor(() => assert.deepEqual(attempts, [3, 2, 4]))
  pending.reject(new Error('Launch failed'))
  assert.deepEqual((await results).map(item => item.status), ['fulfilled', 'fulfilled', 'rejected', 'fulfilled'])
  assert.deepEqual(attempts, [3, 2, 4, 1])
})

test('all toggle combinations distinguish starts, verified switches and recovery, one result per group', async t => {
  let runs = 0
  const { settings, server, other, starts, runner } = await fixture(t, async () => { runs++ })
  for (const start of [true, false]) for (const git of [true, false]) {
    for (const entry of [server, other]) await settings.set(entry, start, git)
    for (const cause of ['start', 'git', 'recovery']) {
      const before = runs
      await starts.startGroup([server, other], cause, async () => {})
      assert.equal(runs - before, Number(cause === 'git' ? git : cause === 'start' && start))
      assert.ok(runner.isActive(1) && runner.isActive(4))
      await runner.stopAll()
    }
  }
})

test('verified A → B → A: Git-only failure pauses the group, retry migrates and subsequent switch runs again', async t => {
  const { settings, server, worker, reverb, root, starts, runner, lifecycle } = await fixture(t)
  const group = [server, worker, reverb]
  const events = () => fs.readFile(path.join(root, 'events'), 'utf8')
  const change = async name => {
    const state = await getGitSnapshot(root, root)
    const ref = `refs/heads/${name}`
    const target = state.branches.find(branch => branch.ref === ref).hash
    return runGitAction(root, root, { action: 'switch', ref, target, revision: state.revision },
      (belongs, apply) => lifecycle.switchRepository(belongs, apply, {
        restartGroup: (ready, _, cause, verify) => starts.startGroup(ready.map(({ id, restart }) => ({
          ...group.find(entry => entry.app.id === id), launch: restart,
        })), cause, verify),
      }))
  }
  await settings.set(server, false, true)
  await change('other')
  await change('main')
  await starts.startGroup(group)
  await t.waitFor(async () => assert.equal((await events()).trim().split('\n').length, 3))
  assert.doesNotMatch(await events(), /migrate/)
  await fs.writeFile(path.join(root, 'fail'), '')
  await assert.rejects(change('other'), /Migrations failed[\s\S]*Current checkout: other/)
  for (const { app } of group) {
    assert.equal(runner.getStatus()[app.id].reason, 'migration')
    assert.doesNotMatch(JSON.stringify(runner.getLogs(app.id)), /SENSITIVE_OUTPUT/)
  }
  assert.equal((await events()).split(':B').length, 2)
  await fs.unlink(path.join(root, 'fail'))
  await starts.startGroup(group)
  await t.waitFor(async () => assert.equal((await events()).trim().split('\n').length, 8))
  assert.equal((await events()).match(/migrate:B/g).length, 2)
  await change('main')
  await t.waitFor(async () => assert.equal((await events()).trim().split('\n').length, 12))
  assert.equal((await events()).trim().split('\n')[8], 'migrate:A')
  await runner.stopAll()
})

test('standalone workers block writes, stop cancels before lifecycle waits and cleanup precedes retry', async t => {
  let runs = 0
  const entered = Promise.withResolvers()
  const cleanup = Promise.withResolvers()
  const { settings, server, worker, starts, runner, lifecycle } = await fixture(t, async ({ signal }) => {
    runs++
    entered.resolve()
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    await cleanup.promise
  })
  await settings.set(server, true, false)
  await starts.startGroup([worker])
  await starts.startGroup([server])
  assert.match(runner.getStatus()[1].message, /Stop this project/)
  assert.equal(runs, 0)
  await lifecycle.stop(2)
  const running = starts.startGroup([worker, server])
  await entered.promise
  assert.equal(runner.getRun(1).pid, null)
  const stopping = lifecycle.stop(1)
  assert.ok(starts.busy())
  cleanup.resolve()
  await Promise.all([running, stopping])
  assert.equal(runs, 1)
  assert.ok(!runner.isActive(1) && !runner.isActive(2) && !starts.busy())
  await starts.startGroup([worker])
  assert.equal(runner.getStatus()[2].reason, 'migration')
})

test('stop, removal and quit cancel preparation before a runner exists', async () => {
  for (const action of ['stop', 'remove', 'quit']) {
    const lifecycle = makeWorkspaceLifecycle({ isActive: () => false, stop: async () => {} })
    const pending = Promise.withResolvers()
    const workspace = { id: 1, path: '/fixture' }
    let launched = false
    const start = lifecycle.start(workspace, { id: 1 }, async (_, guard, signal) => {
      await pending.promise
      signal.throwIfAborted()
      await guard()
    }, async () => { launched = true })
    const cancelled = action === 'stop' ? lifecycle.stop(1) : action === 'quit' ? lifecycle.cancelStarts()
      : lifecycle.remove(async () => workspace, async () => {})
    await new Promise(resolve => setImmediate(resolve))
    pending.resolve()
    await assert.rejects(start, { name: 'AbortError' })
    await cancelled
    assert.equal(launched, false)
  }
})

test('port refusal, stale environment and a late checkout change prevent migration or server spawn', async t => {
  let runs = 0
  const { root, settings, server, starts, runner } = await fixture(t, async () => { runs++ })
  await settings.set(server, true, true)
  let probes = 0
  const ports = makeRunner({ portCheck: async () => {
    probes++
    if (probes === 1) return 'busy'
    if (probes === 3) await fs.appendFile(path.join(root, '.env'), '# changed while checking\n')
    return 'free'
  } })
  t.after(() => ports.stopAll())
  const entry = { ...server, launch: guard => ports.start(server.app, root, guard) }
  await starts.startGroup([entry])
  assert.equal(ports.getStatus()[1].reason, 'port-in-use')
  await starts.startGroup([entry])
  assert.equal(ports.getStatus()[1].reason, 'migration')
  assert.equal(runs, 0)
  await settings.set(server, true, true)
  await starts.startGroup([server], 'git', async () => { if (runs) throw new Error('changed') })
  assert.equal(runs, 1)
  assert.equal(runner.getRun(1).pid, null)
  assert.match(runner.getStatus()[1].message, /checkout changed/)
})

test('a shared database excludes other folders and unconfirmed cleanup retains the reservation', async t => {
  const { root, server, other, settings, runner } = await fixture(t)
  const folder = path.join(root, 'second')
  await fs.mkdir(folder)
  const second = { ...other, app: { ...other.app, path: folder } }
  second.launch = hook => runner.start(second.app, root, hook)
  for (const name of ['composer.json', 'artisan']) await fs.copyFile(path.join(root, name), path.join(folder, name))
  const env = 'APP_ENV=local\nDB_CONNECTION=pgsql\nDB_DATABASE=fixture\nDB_HOST=127.0.0.1\nDB_USERNAME=fixture\n'
  await fs.writeFile(path.join(root, '.env'), env)
  await fs.writeFile(path.join(folder, '.env'), env)
  for (const entry of [server, second]) await settings.set(entry, true, false)
  let runs = 0
  const starts = createMigrationStarts({ settings, processes: runner, current: () => true, execute: async () => {
    runs++
    throw Object.assign(new Error('Cleanup uncertain.'), { code: 'MIGRATION_CLEANUP' })
  } })
  await starts.startGroup([server, second])
  assert.equal(runs, 1)
  assert.ok([1, 4].every(id => runner.getStatus()[id].reason === 'migration'))
  await starts.startGroup([server, second])
  assert.equal(runs, 1)
})
