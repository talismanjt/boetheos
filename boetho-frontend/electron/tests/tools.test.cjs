const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { createToolRunner, runTool } = require('../tool-integrations/index.cjs')

async function fixture(t, names = []) {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'boetheos tools ')))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const root = path.join(base, 'workspace')
  const folder = path.join(root, 'test service ; literal')
  const bin = path.join(base, 'tool bin')
  await fs.mkdir(folder, { recursive: true })
  await fs.mkdir(bin)
  const binary = (name) => path.join(bin, process.platform === 'win32' ? `${name}.exe` : name)
  for (const name of names) await fs.writeFile(binary(name), 'not a real executable', { mode: 0o755 })
  const write = (file, content = '') => fs.writeFile(path.join(folder, file), content)
  const calls = []
  const replies = []
  const fake = async (file, args, options) => {
    calls.push({ file, args, options })
    const response = replies.shift()
    if (response instanceof Error) throw response
    return { stdout: response ?? '' }
  }
  const runner = createToolRunner({
    env: { HOME: base, BOETHO_TOKEN: 'private', DB_PASSWORD: 'private', NODE_OPTIONS: '--require private' },
    paths: async () => [bin], exec: fake, launch: fake,
    openExternal: async (url) => calls.push({ url }),
  })
  return { root, folder, bin, binary, write, calls, replies, run: (action) => runner(root, folder, action) }
}

test('discovery only reads safe command names, not script bodies, .env or tool output', async (t) => {
  const { run, calls, write } = await fixture(t, ['docker', 'code', 'gh', 'php'])
  await write('package.json', JSON.stringify({
    scripts: {
      build: 'echo private', 'test:unit': 'echo private', '--help': 'bad', 'test;id': 'bad',
      'a b': 'bad', 'foo\nbar': 'bad', '$(echo)': 'bad', 'a&b': 'bad', other: 1,
    },
  }))
  await write('pnpm-lock.yaml')
  await write('composer.json', JSON.stringify({ scripts: { 'test-unit': ['echo private'], 'x|y': 'bad' } }))
  await write('artisan', 'private')
  await write('.env', 'APP_KEY=private')
  const result = await run({ kind: 'discover' })
  assert.deepEqual(result.available, ['code', 'gh', 'docker', 'php'])
  assert.deepEqual(result.scripts, [
    'php artisan route:list', 'php artisan migrate:status', 'php artisan tinker', 'php artisan test',
    'composer validate', 'composer show', 'composer run test-unit', 'pnpm run build', 'pnpm run test:unit',
  ])
  assert.doesNotMatch(JSON.stringify(result), /private/)
  assert.deepEqual(calls, [])
})

test('package commands follow local locks and results are bounded', async (t) => {
  const { run, write, folder } = await fixture(t)
  await write('package.json', '{"scripts":{"build":"do not execute"}}')
  for (const [lock, manager] of [['package-lock.json', 'npm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun']]) {
    await write(lock)
    assert.deepEqual((await run({ kind: 'discover' })).scripts, [`${manager} run build`])
    await fs.unlink(path.join(folder, lock))
  }
  const scripts = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`task${i}`, 'echo private']))
  await write('package.json', JSON.stringify({ packageManager: 'pnpm@10', scripts }))
  const result = await run({ kind: 'discover' })
  assert.equal(result.scripts.length, 100)
  assert.equal(result.scripts[0], 'pnpm run task0')
  await write('package.json', ' '.repeat(1024 * 1024) + '{"scripts":{"ignored":"true"}}')
  await write('composer.json', '{broken')
  assert.deepEqual((await run({ kind: 'discover' })).scripts, [])
})

test('linked scripts and executables inside the workspace do not supply discovery results', async (t) => {
  const { run, folder, binary, write } = await fixture(t)
  // macOS can resolve real apps in /Applications even with an empty fixture bin.
  const baseline = await run({ kind: 'discover' })
  await write('private', '{"scripts":{"private":"true"}}')
  await fs.symlink(path.join(folder, 'private'), path.join(folder, 'package.json'))
  await fs.chmod(path.join(folder, 'private'), 0o755)
  await fs.symlink(path.join(folder, 'private'), binary('gh'))
  const result = await run({ kind: 'discover' })
  assert.deepEqual(result.scripts, [])
  assert.deepEqual(result.available, baseline.available)
  assert.equal(result.available.includes('gh'), false)
})

test('only validated workspace files and lines reach the selected editor as literal argv', async (t) => {
  const { run, write, calls, folder, binary, bin, root } = await fixture(t, ['code'])
  const file = 'space ; $HOME.ts'
  await write(file)
  const action = { kind: 'editor', editor: 'code', file, line: 17 }
  await run(action)
  assert.equal(calls[0].file, binary('code'))
  assert.deepEqual(calls[0].args, ['--goto', `${path.join(folder, file)}:17`])
  assert.equal(calls[0].options.cwd, folder)
  assert.equal(calls[0].options.shell, false)
  assert.deepEqual(Object.keys(calls[0].options.env).sort(), ['HOME', 'NO_COLOR', 'PATH'])
  await fs.symlink(binary('code'), path.join(folder, 'escape'))
  for (const change of [
    { file: binary('code') }, { file: 'escape' }, { file: '..' }, { file: 'missing' }, { line: 0 },
    { line: '1:3' }, { line: 1.5 }, { editor: '/bin/sh' }, { editor: 'constructor' },
  ]) await assert.rejects(run({ ...action, ...change }))
  await assert.rejects(run({ ...action, editor: 'cursor' }), /Install cursor/)
  await assert.rejects(runTool(root, bin, { kind: 'discover' }), /inside the workspace/)
  assert.equal(calls.length, 1)
})

test('DBeaver only receives one saved ID, and unknown actions cannot execute', async (t) => {
  const { run, calls } = await fixture(t, ['dbeaver'])
  for (const connection of ['id|password=private', '-config', 'jdbc:postgresql://host', ['id'], 'id\n']) {
    await assert.rejects(run({ kind: 'dbeaver', connection }), /saved DBeaver connection ID/)
  }
  await assert.rejects(run({ kind: 'sh', command: 'echo private' }), /Unsupported tool/)
  await assert.rejects(run(null), /Select a tool/)
  await run({ kind: 'dbeaver', connection: 'postgres-jdbc-1.2_3' })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].args, ['-con', 'id=postgres-jdbc-1.2_3'])
})

test('browser handoffs allow only fixed loopback and canonical GitHub PR or Actions links', async (t) => {
  const { run, calls } = await fixture(t)
  for (const port of [0, 65536, -1, 1.3, '8025', '8025@host']) await assert.rejects(run({ kind: 'mailpit', port }))
  const base = 'https://github.com/org/project'
  for (const url of [
    'https://github.com.evil/org/project/pull/1', 'https://github.com@host/org/project/pull/1',
    'file:///etc/passwd', 'https://github.com/org/../pull/1', `${base}/pull/1?token=private`,
    `${base}/actions/runs/42#hash`, `${base}/pull/%2f`, `${base}/issues/2`, [base],
  ]) await assert.rejects(run({ kind: 'githubOpen', url }), /GitHub.com/)
  await run({ kind: 'mailpit', port: 8025 })
  await run({ kind: 'githubOpen', url: `${base}/actions/runs/42` })
  await run({ kind: 'githubOpen', url: `${base}/pull/1` })
  assert.deepEqual(calls, [
    { url: 'http://127.0.0.1:8025/' }, { url: `${base}/actions/runs/42` }, { url: `${base}/pull/1` },
  ])
})

test('GitHub reads current branch PR and CI; untrusted text and returned links never reach the renderer', async (t) => {
  const { run, calls, replies } = await fixture(t, ['git', 'gh'])
  replies.push('feature/foo\n', 'git@github.com:org/repo.git\n',
    '[{"number":9,"state":"OPEN","title":"private","url":"https://host/private"}]',
    '[{"databaseId":34,"conclusion":"success"},{"databaseId":35,"status":"private"}]')
  const result = await run({ kind: 'github' })
  assert.equal(result.text, 'PR #9 · open\nCI #34 · success\nCI #35 · unknown')
  assert.deepEqual(result.links.map((link) => link.url), [
    'https://github.com/org/repo/pull/9', 'https://github.com/org/repo/actions/runs/34',
    'https://github.com/org/repo/actions/runs/35',
  ])
  assert.ok(calls[2].args.includes('--head=feature/foo'))
  assert.ok(calls[3].args.includes('--branch=feature/foo'))
  assert.ok(calls[2].args.includes('github.com/org/repo'))
  assert.ok(calls.every(({ options }) => !options.shell && options.timeout && options.maxBuffer <= 256 * 1024))
})

test('GitHub rejects unsafe origins before contacting gh and distinguishes auth and network failures', async (t) => {
  const { run, calls, replies } = await fixture(t, ['git', 'gh'])
  replies.push('main', 'https://private@github.com/org/name.git')
  await assert.rejects(run({ kind: 'github' }), /without embedded credentials/)
  assert.equal(calls.length, 2)
  for (const [stderr, message] of [['HTTP 401 private', /gh auth login/], ['dial tcp private', /network/]]) {
    replies.push('main', 'https://github.com/org/repo', Object.assign(new Error('private'), { stderr }))
    await assert.rejects(run({ kind: 'github' }), (error) => {
      assert.match(error.message, message)
      assert.doesNotMatch(error.message, /private/)
      return true
    })
  }
})

test('Compose only returns service, state, health and ports from local project status', async (t) => {
  const { run, calls, write, replies, folder } = await fixture(t, ['docker'])
  await assert.rejects(run({ kind: 'compose' }), /compose.yaml/)
  await write('compose.yml')
  const row = {
    Service: 'api', State: 'running', Health: 'healthy', Command: 'private', Labels: 'private',
    Publishers: [{ URL: 'private', PublishedPort: 8080, TargetPort: 80 }],
  }
  replies.push(JSON.stringify([row]), JSON.stringify(row) + '\n{"Service":"db","State":"exited"}\n')
  assert.equal((await run({ kind: 'compose' })).text, 'api · running · healthy · 8080→80')
  assert.equal((await run({ kind: 'compose' })).text, 'api · running · healthy · 8080→80\ndb · exited')
  assert.equal(calls[0].options.cwd, folder)
  assert.deepEqual(calls[0].args, ['compose', '-f', 'compose.yml', 'ps', '--all', '--format', 'json'])
})

test('Bruno requires a local collection; command output and failure details remain private', async (t) => {
  const { run, calls, write, replies, folder } = await fixture(t, ['bru'])
  await assert.rejects(run({ kind: 'bruno' }), /collection folder/)
  await write('bruno.json', '{}')
  replies.push('private response')
  assert.doesNotMatch((await run({ kind: 'bruno' })).text, /private/)
  assert.equal(calls[0].options.cwd, folder)
  assert.deepEqual(calls[0].args, ['run', '--sandbox', 'safe'])
  for (const [details, message] of [
    [{ killed: true }, /timed out/], [{ code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }, /256 KiB/], [{}, /Bruno failed/],
  ]) {
    replies.push(Object.assign(new Error('private'), { ...details, stderr: 'private' }))
    await assert.rejects(run({ kind: 'bruno' }), (error) => {
      assert.match(error.message, message)
      assert.doesNotMatch(error.message, /private/)
      return true
    })
  }
})
