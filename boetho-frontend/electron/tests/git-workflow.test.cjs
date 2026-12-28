const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')
const { getGitSnapshot, getGitTrackingStatus, repositoryMatcher, runGitAction } = require('../git-workflow.cjs')
const { makeRunner, makeWorkspaceLifecycle } = require('../processes.cjs')

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

async function fixture(testContext) {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'boetheos-git-test-'))
  testContext.after(() => fs.rm(parent, { recursive: true, force: true }))
  const workspace = path.join(parent, 'workspace')
  const remote = path.join(parent, 'central.git')
  await fs.mkdir(workspace)
  const project = path.join(workspace, 'project')
  await fs.mkdir(project)
  git(parent, 'init', '--bare', '-b', 'main', remote)
  git(project, 'init', '-b', 'main')
  git(project, 'config', 'user.name', 'Fixture Author')
  git(project, 'config', 'user.email', 'fixture@example.invalid')
  git(project, 'config', 'commit.gpgsign', 'false')
  await fs.writeFile(path.join(project, 'base.txt'), 'base\n')
  git(project, 'add', '--', 'base.txt')
  git(project, 'commit', '-m', 'Initial fixture')
  git(project, 'remote', 'add', 'origin', remote)
  git(project, 'push', '-u', 'origin', 'main')
  const snapshot = () => getGitSnapshot(workspace, project)
  const act = (state, action) => runGitAction(workspace, project, { ...action, revision: state.revision })
  return { parent, workspace, project, remote, snapshot, act }
}

test('Git Workflow branch, commit, publish, fetch, and stash preserve explicit branch boundaries', async (t) => {
  const { project, remote, snapshot, act } = await fixture(t)
  const initial = await snapshot()
  assert.equal(initial.branch, 'main')
  assert.equal(initial.upstream, 'origin/main')
  assert.equal(initial.author, 'Fixture Author')
  assert.equal(initial.commits[0].subject, 'Initial fixture')
  assert.deepEqual(initial.commits[0].parents, [])
  await act(initial, { action: 'create-branch', ref: 'feat/workspace-tools' })
  const feature = await snapshot()
  assert.equal(feature.featureName, 'Workspace tools')
  assert.equal(feature.branchSlug, 'workspace-tools')
  assert.equal(feature.upstream, null)
  assert.notEqual(feature.revision, initial.revision)

  await fs.writeFile(path.join(project, 'new notes.txt'), 'notes\n')
  const dirty = await snapshot()
  await assert.rejects(act(feature, { action: 'stage', files: ['new notes.txt'] }), /state changed/)
  await assert.rejects(act(dirty, { action: 'stage', files: [':(glob)*'] }), /existing changed files/)
  await act(dirty, { action: 'stage', files: ['new notes.txt'] })
  const staged = await snapshot()
  assert.equal(staged.changes[0].code, 'A ')
  await act(staged, { action: 'unstage', files: ['new notes.txt'] })
  await act(await snapshot(), { action: 'stage', files: ['new notes.txt'] })
  await act(await snapshot(), { action: 'commit', message: 'feat: add notes' })
  const commit = await snapshot()
  assert.equal(commit.commits[0].parents[0], feature.head)
  assert.equal(commit.commits[0].author, 'Fixture Author')

  await act(commit, { action: 'publish', remote: 'origin' })
  const published = await snapshot()
  assert.equal(published.upstream, 'origin/feat/workspace-tools')
  assert.equal(git(remote, 'rev-parse', 'refs/heads/feat/workspace-tools'), published.head)
  assert.equal(git(remote, 'rev-parse', 'refs/heads/main'), initial.head)
  await assert.rejects(act(published, { action: 'push', remote: 'origin', ref: 'refs/heads/main' }), /different remote branch/)
  await act(published, { action: 'push', remote: 'origin', ref: published.remoteRef })
  await act(await snapshot(), { action: 'fetch', remote: 'origin' })

  await fs.writeFile(path.join(project, 'untracked.txt'), 'work in progress\n')
  const untracked = await snapshot()
  await assert.rejects(act(untracked, { action: 'stash', message: 'Notes draft' }), /Include untracked/)
  await act(untracked, { action: 'stash', message: 'Notes draft', includeUntracked: true })
  const stashed = await snapshot()
  assert.equal(stashed.changes.length, 0)
  assert.match(stashed.stashes[0].subject, /Notes draft/)
  await act(stashed, { action: 'stash-apply', target: stashed.stashes[0].hash })
  const restored = await snapshot()
  assert.equal(restored.changes[0].path, 'untracked.txt')
  assert.equal(restored.stashes.length, 1)
})

test('Git Workflow refuses diverged pull and can stage and recover from a rebase conflict', async (t) => {
  const { parent, project, remote, snapshot, act } = await fixture(t)
  const peer = path.join(parent, 'peer')
  git(parent, 'clone', remote, peer)
  git(peer, 'config', 'user.name', 'Other Author')
  git(peer, 'config', 'user.email', 'other@example.invalid')
  git(peer, 'config', 'commit.gpgsign', 'false')
  await fs.writeFile(path.join(peer, 'remote-only.txt'), 'remote\n')
  git(peer, 'add', '--', 'remote-only.txt')
  git(peer, 'commit', '-m', 'Advance upstream')
  git(peer, 'push')
  const before = await snapshot()
  await act(before, { action: 'pull', remote: 'origin', ref: before.remoteRef })
  assert.equal((await snapshot()).commits[0].subject, 'Advance upstream')

  await fs.writeFile(path.join(project, 'base.txt'), 'local change\n')
  git(project, 'commit', '-am', 'Local change')
  await fs.writeFile(path.join(peer, 'base.txt'), 'remote change\n')
  git(peer, 'commit', '-am', 'Remote change')
  git(peer, 'push')
  const diverged = await snapshot()
  await assert.rejects(act(diverged, { action: 'pull', remote: 'origin', ref: diverged.remoteRef }), /fast.forward/i)
  const afterPull = await snapshot()
  assert.deepEqual([afterPull.ahead, afterPull.behind], [1, 1])
  assert.equal(afterPull.head, diverged.head)
  const base = afterPull.branches.find(({ name }) => name === 'origin/main')
  const rebase = { action: 'rebase', ref: base.ref, target: base.hash }
  await assert.rejects(act(afterPull, rebase), /conflict/i)
  const conflict = await snapshot()
  assert.equal(conflict.operation, 'rebase')
  assert.equal(conflict.changes[0].conflict, true)
  await act(conflict, { action: 'rebase-abort' })
  assert.equal((await snapshot()).head, diverged.head)

  await assert.rejects(act(await snapshot(), rebase), /conflict/i)
  await fs.writeFile(path.join(project, 'base.txt'), 'resolved change\n')
  await act(await snapshot(), { action: 'stage', files: ['base.txt'] })
  await act(await snapshot(), { action: 'rebase-continue' })
  const rebased = await snapshot()
  assert.equal(rebased.operation, null)
  assert.equal(rebased.changes.length, 0)
  assert.equal(rebased.commits[0].parents[0], base.hash)
})

test('Git stash pop restores a selected older stash and removes only that entry', async (t) => {
  const { project, snapshot, act } = await fixture(t)
  await fs.writeFile(path.join(project, 'base.txt'), 'staged draft\n')
  git(project, 'add', '--', 'base.txt')
  await fs.writeFile(path.join(project, 'notes.txt'), 'untracked draft\n')
  await act(await snapshot(), { action: 'stash', message: 'Older draft', includeUntracked: true })

  await fs.writeFile(path.join(project, 'base.txt'), 'latest draft\n')
  await act(await snapshot(), { action: 'stash', message: 'Latest draft' })

  const state = await snapshot()
  const [latest, older] = state.stashes
  assert.match(older.subject, /Older draft/)
  assert.match(latest.subject, /Latest draft/)
  await assert.rejects(act(state, { action: 'stash-pop', ref: latest.ref, target: older.hash }), /no longer at the selected position/)
  await act(state, { action: 'stash-pop', ref: older.ref, target: older.hash })

  const restored = await snapshot()
  assert.deepEqual(restored.stashes, [latest])
  assert.deepEqual(restored.changes.map(({ code, path }) => [code, path]), [['M ', 'base.txt'], ['??', 'notes.txt']])
  assert.equal(await fs.readFile(path.join(project, 'base.txt'), 'utf8'), 'staged draft\n')
  assert.equal(await fs.readFile(path.join(project, 'notes.txt'), 'utf8'), 'untracked draft\n')
  await assert.rejects(act(restored, { action: 'stash-pop', ref: latest.ref, target: latest.hash }), /working tree changes/)
})

test('Git stash pop rejects an externally shifted non-tip stash and retains a stash when the restore conflicts', async (t) => {
  const { project, snapshot, act } = await fixture(t)
  for (const message of ['Oldest draft', 'Middle draft', 'Newest draft']) {
    await fs.writeFile(path.join(project, 'base.txt'), `${message}\n`)
    await act(await snapshot(), { action: 'stash', message })
  }

  const before = await snapshot()
  const [newest, middle, oldest] = before.stashes
  git(project, 'stash', 'drop', middle.ref)
  await assert.rejects(act(before, { action: 'stash-pop', ref: oldest.ref, target: oldest.hash }), /state changed/)
  const shifted = await snapshot()
  assert.deepEqual(shifted.stashes.map(({ hash }) => hash), [newest.hash, oldest.hash])
  assert.equal(shifted.changes.length, 0)

  await fs.writeFile(path.join(project, 'base.txt'), 'new branch contents\n')
  git(project, 'commit', '-am', 'Change the restore target')
  const clean = await snapshot()
  await assert.rejects(act(clean, { action: 'stash-pop', ref: newest.ref, target: newest.hash }), /conflict/i)
  const conflicted = await snapshot()
  assert.deepEqual(conflicted.stashes, clean.stashes)
  assert.equal(conflicted.changes[0].conflict, true)
})

test('Git Workflow rejects a Git repository above the selected workspace and a project outside it', async (t) => {
  const { workspace, project, snapshot } = await fixture(t)
  const child = path.join(project, 'subfolder')
  await fs.mkdir(child)
  assert.equal((await getGitSnapshot(workspace, child)).root, (await snapshot()).root)
  await assert.rejects(getGitSnapshot(child, child), /inside the selected workspace/)
  await assert.rejects(getGitSnapshot(child, project), /inside the selected workspace/)
})

test('Git Workflow reads an empty repository without inventing a commit or remote', async (t) => {
  const { workspace } = await fixture(t)
  const empty = path.join(workspace, 'empty')
  await fs.mkdir(empty)
  git(empty, 'init', '-b', 'main')
  const snapshot = await getGitSnapshot(workspace, empty)
  assert.equal(snapshot.branch, 'main')
  assert.equal(snapshot.head, null)
  assert.deepEqual(snapshot.commits, [])
  assert.deepEqual(snapshot.remotes, [])

  await fs.writeFile(path.join(empty, '--example.txt'), 'example\n')
  await fs.writeFile(path.join(empty, 'another.txt'), 'another\n')
  const dirty = await getGitSnapshot(workspace, empty)
  const files = ['--example.txt']
  await runGitAction(workspace, empty, { action: 'stage', files, revision: dirty.revision })
  const staged = await getGitSnapshot(workspace, empty)
  assert.equal(staged.changes.find(({ path }) => path === files[0]).code, 'A ')
  assert.equal(staged.changes.find(({ path }) => path === 'another.txt').code, '??')
  await runGitAction(workspace, empty, { action: 'unstage', files, revision: staged.revision })
  assert.equal(await fs.readFile(path.join(empty, files[0]), 'utf8'), 'example\n')
  assert.ok((await getGitSnapshot(workspace, empty)).changes.every(({ code }) => code === '??'))
})


test('tracking summary stays inside the workspace and compares cached upstream refs without fetching', async (t) => {
  const { parent, workspace, project, remote, snapshot, act } = await fixture(t)
  const peer = path.join(parent, 'peer')
  git(parent, 'clone', remote, peer)
  git(peer, 'config', 'user.name', 'Fixture Peer')
  git(peer, 'config', 'user.email', 'peer@example.invalid')
  git(peer, 'config', 'commit.gpgsign', 'false')
  git(peer, 'commit', '--allow-empty', '-m', 'Advance upstream')
  git(peer, 'push')
  assert.deepEqual(await getGitTrackingStatus(workspace, project), { status: 'current', ahead: 0, behind: 0 })

  await act(await snapshot(), { action: 'fetch', remote: 'origin' })
  assert.deepEqual(await getGitTrackingStatus(workspace, project), { status: 'behind', ahead: 0, behind: 1 })

  const child = path.join(project, 'subfolder')
  await fs.mkdir(child)
  const outside = await getGitTrackingStatus(child, child)
  assert.equal(outside.status, 'unavailable')
  assert.match(outside.message, /inside the selected workspace/)
})

test('Git Workflow leaves the index intact when a detached commit is declined', async (t) => {
  const { project, snapshot, act } = await fixture(t)
  git(project, 'switch', '--detach')
  await fs.writeFile(path.join(project, 'base.txt'), 'staged content\n')
  const dirty = await snapshot()
  await act(dirty, { action: 'stage', files: ['base.txt'] })
  const staged = await snapshot()
  await assert.rejects(act(staged, { action: 'commit', message: 'Detached change' }), /switch to a branch/i)
  const after = await snapshot()
  assert.equal(after.head, staged.head)
  assert.equal(after.changes[0].code, 'M ')
})

test('Git branch switch restarts only active services in the selected working tree', async (t) => {
  const { parent, workspace, project, snapshot } = await fixture(t)
  const service = path.join(project, 'service')
  const nested = path.join(project, 'nested')
  const sibling = path.join(workspace, 'sibling')
  const runner = makeRunner()
  t.after(() => runner.stopAll())
  const lifecycle = makeWorkspaceLifecycle(runner)
  await Promise.all([service, nested, sibling].map((folder) => fs.mkdir(folder)))
  await fs.writeFile(path.join(project, '.gitignore'), 'nested/\n.env.fixture\n')
  const script = (branch) => `console.log(process.pid + ' ${branch}'); setInterval(() => {}, 1000)\n`
  await fs.writeFile(path.join(service, 'serve.cjs'), script('main'))
  await fs.writeFile(path.join(nested, 'serve.cjs'), script('nested'))
  await fs.writeFile(path.join(sibling, 'serve.cjs'), script('sibling'))
  git(nested, 'init', '-b', 'main')
  git(sibling, 'init', '-b', 'main')
  git(project, 'add', '.gitignore', 'service/serve.cjs')
  git(project, 'commit', '-m', 'Run a local service')
  git(project, 'switch', '-c', 'feature')
  await fs.writeFile(path.join(service, 'serve.cjs'), script('feature'))
  git(project, 'commit', '-am', 'Change service on feature')
  git(project, 'switch', '-c', 'removed-service')
  git(project, 'rm', 'service/serve.cjs')
  git(project, 'commit', '-m', 'Remove the service')
  git(project, 'switch', '-c', 'tracks-config', 'main')
  await fs.writeFile(path.join(project, '.env.fixture'), 'tracked fixture\n')
  git(project, 'add', '-f', '.env.fixture')
  git(project, 'commit', '-m', 'Track a previously ignored file')
  git(project, 'switch', 'main')

  const start = (id, name, directory) => {
    const application = { id, name, path: directory, command: 'run service', port: null }
    return lifecycle.start({ id: 1, path: workspace }, application, () => runner.startExecutable(application, workspace, {
      file: process.execPath, args: ['serve.cjs'],
    }))
  }
  async function output(id, value) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const log = runner.getLogs(id).find(({ stream, message }) => stream === 'stdout' && message.endsWith(' ' + value))
      if (log) return log.message
      await delay(25)
    }
    assert.fail(`Service ${id} did not report ${value}.`)
  }
  function change(state, branch) {
    const ref = `refs/heads/${branch}`
    const { hash } = state.branches.find((item) => item.ref === ref)
    return runGitAction(workspace, service, { action: 'switch', ref, target: hash, revision: state.revision }, lifecycle.switchRepository)
  }

  await Promise.all([start(1, 'Web', service), start(2, 'Nested', nested), start(3, 'Sibling', sibling), start(4, 'Manual', service)])
  await lifecycle.stop(4)
  const [main, nestedRun, siblingRun] = await Promise.all([output(1, 'main'), output(2, 'nested'), output(3, 'sibling')])
  const belongs = await repositoryMatcher(workspace, service)
  assert.deepEqual(await lifecycle.previewSwitch(belongs), [{ id: 1, name: 'Web' }])
  const initial = await snapshot()
  assert.match((await change(initial, 'main')).output, /Already on main/)
  await fs.writeFile(path.join(project, 'untracked.txt'), 'Keep my changes\n')
  await assert.rejects(change(initial, 'feature'), /state changed/)
  await assert.rejects(change(await snapshot(), 'feature'), /Commit or stash/)
  assert.equal(await output(1, 'main'), main)
  assert.equal(await fs.readFile(path.join(project, 'untracked.txt'), 'utf8'), 'Keep my changes\n')
  await fs.unlink(path.join(project, 'untracked.txt'))
  const localConfig = path.join(project, '.env.fixture')
  await fs.writeFile(localConfig, 'local configuration\n')
  await assert.rejects(change(await snapshot(), 'tracks-config'), /would be overwritten[\s\S]*Current checkout: main/)
  assert.equal(await fs.readFile(localConfig, 'utf8'), 'local configuration\n')
  const restored = await output(1, 'main')
  assert.notEqual(restored, main)

  const otherTree = path.join(parent, 'other-worktree')
  git(project, 'worktree', 'add', otherTree, 'feature')
  assert.equal(await belongs(otherTree), false)
  const beforeConflict = runner.getRun(1)
  await assert.rejects(change(await snapshot(), 'feature'), /already checked out in another worktree[\s\S]*Current checkout: main/)
  assert.equal(runner.getRun(1).generation, beforeConflict.generation)
  git(project, 'worktree', 'remove', otherTree)

  const switched = await change(await snapshot(), 'feature')
  assert.match(switched.output, /Startup requested for 1 previously active service/)
  assert.equal((await snapshot()).branch, 'feature')
  assert.notEqual((await output(1, 'feature')).split(' ')[0], restored.split(' ')[0])
  assert.equal(await output(2, 'nested'), nestedRun)
  assert.equal(await output(3, 'sibling'), siblingRun)
  assert.equal(runner.getStatus()[4].status, 'stopped')

  await assert.rejects(change(await snapshot(), 'removed-service'), /Paused for review: Web[\s\S]*Current checkout: removed-service/)
  assert.equal((await snapshot()).branch, 'removed-service')
  assert.equal(runner.getStatus()[1].status, 'stopped')
})

test('only a verified unchanged checkout restores services after a partial stop or moved ref', async (t) => {
  const { workspace, project, snapshot } = await fixture(t)
  git(project, 'branch', 'feature')
  git(project, 'commit', '--allow-empty', '-m', 'Advance main')
  const state = await snapshot()
  const ref = 'refs/heads/feature'
  const target = state.branches.find(item => item.ref === ref).hash
  const request = { revision: state.revision, action: 'switch', ref, target }
  const running = new Set()
  const launches = []
  let failStop = true
  const lifecycle = makeWorkspaceLifecycle({
    getWorkingDirectory: () => project,
    isActive: id => running.has(id),
    stop: async id => {
      if (failStop && id === 2) throw new Error('Could not stop')
      running.delete(id)
    },
    getStatus: () => Object.fromEntries([...running].map(id => [id, { status: 'running' }])),
  })
  for (const id of [1, 2]) {
    await lifecycle.start({ id, path: id === 1 ? workspace : project }, { id, name: `App ${id}` }, () => {
      running.add(id)
      launches.push(id)
    })
  }
  function change(beforeStop) {
    return runGitAction(workspace, project, request, (belongs, apply) =>
      lifecycle.switchRepository(belongs, apply, { expectedIds: [2, 1], beforeStop }))
  }
  await assert.rejects(change(), /Could not stop App 2[\s\S]*Startup requested for 1/)
  assert.deepEqual(launches, [1, 2, 1])
  assert.equal((await snapshot()).branch, 'main')

  failStop = false
  await assert.rejects(change(() => git(project, 'update-ref', ref, state.head, target)), /reference moved[\s\S]*Startup requested for 2/)
  assert.deepEqual(launches, [1, 2, 1, 1, 2])
  git(project, 'update-ref', ref, target, state.head)
  await assert.rejects(change(() => git(project, 'switch', '-c', 'external')), /state changed during shutdown[\s\S]*Paused for review: App 1, App 2/)
  assert.equal((await snapshot()).branch, 'external')
  assert.equal(running.size, 0)
  assert.deepEqual(launches, [1, 2, 1, 1, 2])
})

test('a successful Git command must still leave the requested branch at the reviewed commit', async (t) => {
  const { project, snapshot, act } = await fixture(t)
  git(project, 'branch', 'feature')
  const state = await snapshot()
  const hooks = path.join(project, '.git', 'hooks')
  await fs.mkdir(hooks, { recursive: true })
  git(project, 'config', 'core.hooksPath', hooks)
  await fs.writeFile(path.join(hooks, 'post-checkout'), '#!/bin/sh\ngit commit -q --allow-empty -m "Advance during checkout"\n', { mode: 0o700 })
  await assert.rejects(act(state, { action: 'switch', ref: 'refs/heads/feature', target: state.head }),
    /Could not verify the selected branch[\s\S]*Current checkout: feature/)
  const actual = await snapshot()
  assert.equal(actual.branch, 'feature')
  assert.notEqual(actual.head, state.head)
})

test('service mutations cannot race a branch switch after its shutdown phase', async () => {
  let running = false
  const workspace = { id: 1, path: '/workspace' }
  const service = { id: 1, name: 'Web' }
  const lifecycle = makeWorkspaceLifecycle({
    stop: async () => { running = false },
    isActive: () => running,
    getWorkingDirectory: () => workspace.path,
    getStatus: () => ({ 1: { status: running ? 'starting' : 'stopped' } }),
  })
  const launch = async () => { running = true }
  await lifecycle.start(workspace, service, launch)
  const applying = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const changing = lifecycle.switchRepository(() => true, async () => {
    assert.equal(running, false)
    applying.resolve()
    await finish.promise
    return { output: 'Switched' }
  })

  await applying.promise
  try {
    await assert.rejects(lifecycle.start(workspace, service, launch), /branch switch/)
    await assert.rejects(lifecycle.stop(service.id), /branch switch/)
    await assert.rejects(lifecycle.remove(async () => workspace, () => assert.fail('Removed workspace during checkout')), /branch switch/)
  } finally {
    finish.resolve()
    await changing
  }
  assert.equal(running, true)
})
