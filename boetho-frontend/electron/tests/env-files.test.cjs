const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { readEnv, saveEnv, setupEnvSafety, saveSetupEnv, listEnvVariants, readEnvVariant, detectProjectFramework } = require('../env-files.cjs')

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'boetho-env-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const workspace = path.join(root, 'workspace')
  const project = path.join(workspace, 'project')
  await fs.mkdir(project, { recursive: true })
  return { root, workspace, project, env: path.join(project, '.env') }
}

test('keeps the example intact and saves exact local UTF-8 text', async (t) => {
  const { workspace, project, env } = await fixture(t)
  const example = path.join(project, '.env.example')
  const template = '# example\r\nAPP_NAME=Boetho\r\n'
  const content = '\uFEFF# chosen config\r\nAPP_NAME="示例"\r\n'
  await fs.writeFile(example, template)
  assert.deepEqual(await readEnv(workspace, project), {
    content: null, revision: null, example: template,
  })

  const saved = await saveEnv(workspace, project, content, null)
  assert.deepEqual(await readEnv(workspace, project), { ...saved, content, example: template })
  assert.equal(await fs.readFile(env, 'utf8'), content)
  assert.equal(await fs.readFile(example, 'utf8'), template)
  assert.deepEqual((await fs.readdir(project)).sort(), ['.env', '.env.example'])
  if (process.platform !== 'win32') assert.equal((await fs.stat(env)).mode & 0o077, 0)
})

test('lists variants and reads only the selected regular project file', async (t) => {
  const { workspace, project } = await fixture(t)
  await fs.writeFile(path.join(project, '.env'), 'BASE=1\n')
  await fs.writeFile(path.join(project, '.env.example'), 'EXAMPLE=1\n')
  await fs.writeFile(path.join(project, '.env.local'), 'LOCAL=1\n')
  await fs.writeFile(path.join(project, '.env.development.local'), 'DEV=1\n')
  await fs.writeFile(path.join(project, '.env.boetho.staging.tmp'), 'TEMP=1\n')
  await fs.mkdir(path.join(project, '.env.folder'))
  assert.deepEqual(await listEnvVariants(workspace, project), ['.env.development.local', '.env.example', '.env.local'])
  assert.equal((await readEnvVariant(workspace, project, '.env.local')).content, 'LOCAL=1\n')
  for (const name of ['../.env.local', '.env.foo/bar', '.env.local\n', '.env.boetho.staging.tmp']) {
    await assert.rejects(readEnvVariant(workspace, project, name), /valid environment file/)
  }
  await fs.link(path.join(project, '.env.local'), path.join(project, '.env.linked'))
  await assert.rejects(readEnvVariant(workspace, project, '.env.linked'), /single link/)
  await assert.rejects(readEnvVariant(workspace, project, '.env.missing'), /no longer/)
})

test('rejects external changes and serializes concurrent saves', async (t) => {
  const { workspace, project, env } = await fixture(t)
  const original = await saveEnv(workspace, project, 'APP_NAME=first\n', null)
  await fs.writeFile(env, 'APP_NAME=external\n')
  await assert.rejects(saveEnv(workspace, project, 'APP_NAME=stale\n', original.revision), /changed on disk/)
  assert.equal(await fs.readFile(env, 'utf8'), 'APP_NAME=external\n')

  const current = await readEnv(workspace, project)
  const results = await Promise.allSettled([
    saveEnv(workspace, project, 'APP_NAME=one\n', current.revision),
    saveEnv(workspace, project, 'APP_NAME=two\n', current.revision),
  ])
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  assert.match(results.find((result) => result.status === 'rejected').reason.message, /changed on disk/)
  assert.match(await fs.readFile(env, 'utf8'), /^APP_NAME=(one|two)\n$/)
})

test('rejects linked files, aliased project folders, and paths outside the workspace', async (t) => {
  const { root, workspace, project, env } = await fixture(t)
  const outside = path.join(root, 'outside')
  await fs.mkdir(outside)
  const secret = path.join(outside, '.env')
  await fs.writeFile(secret, 'TEST_FIXTURE=protected')
  await assert.rejects(readEnv(workspace, outside), /inside the selected workspace/)
  await fs.link(secret, env)
  await assert.rejects(readEnv(workspace, project), /regular/)
  await assert.rejects(saveEnv(workspace, project, 'changed', null), /regular/)
  await fs.unlink(env)
  await fs.symlink(project, path.join(workspace, 'alias'), 'junction')
  await assert.rejects(readEnv(workspace, path.join(workspace, 'alias')), /regular project folder/)
  try {
    await fs.symlink(secret, env, 'file')
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error
    return
  }
  await assert.rejects(readEnv(workspace, project), /regular/)
  await assert.rejects(saveEnv(workspace, project, 'changed', null), /regular/)
  assert.equal(await fs.readFile(secret, 'utf8'), 'TEST_FIXTURE=protected')
})

test('rejects oversized and invalid text', async (t) => {
  const { workspace, project, env } = await fixture(t)
  const oversized = 'x'.repeat(256 * 1024 + 1)
  await assert.rejects(saveEnv(workspace, project, oversized, null), /limit/)
  await fs.writeFile(env, oversized)
  await assert.rejects(readEnv(workspace, project), /limit/)
  await fs.writeFile(env, Buffer.from([0xc3, 0x28]))
  await assert.rejects(readEnv(workspace, project), /UTF-8/)
  await assert.rejects(saveEnv(workspace, project, 'x\0x', null), /UTF-8/)
})

test('saves the chosen environment variant without modifying .env or other variants', async (t) => {
  const { workspace, project, env } = await fixture(t)
  const local = path.join(project, '.env.local')
  const example = path.join(project, '.env.example')
  await fs.writeFile(env, 'BASE=1\n')
  await fs.writeFile(local, 'LOCAL=1\n')
  await fs.writeFile(example, 'EXAMPLE=1\n')
  const { revision } = await readEnvVariant(workspace, project, '.env.local')
  await assert.rejects(saveEnv(workspace, project, 'LOCAL=2\n', revision, '../.env.local'), /valid environment file/)
  const saved = await saveEnv(workspace, project, 'LOCAL=2\n', revision, '.env.local')
  assert.deepEqual(await readEnvVariant(workspace, project, '.env.local'), { ...saved, content: 'LOCAL=2\n' })
  await assert.rejects(saveEnv(workspace, project, 'STALE=1\n', revision, '.env.local'), /\.env\.local changed on disk/)
  await assert.rejects(saveEnv(workspace, project, 'WRONG=1\n', saved.revision, '.env.example'), /\.env\.example changed on disk/)
  assert.equal(await fs.readFile(env, 'utf8'), 'BASE=1\n')
  const template = await readEnvVariant(workspace, project, '.env.example')
  await saveEnv(workspace, project, 'EXAMPLE=2\n', template.revision, '.env.example')
  assert.equal(await fs.readFile(example, 'utf8'), 'EXAMPLE=2\n')
  await fs.unlink(local)
  await assert.rejects(saveEnv(workspace, project, 'LOCAL=3\n', saved.revision, '.env.local'), /changed on disk/)
  await assert.rejects(fs.access(local), { code: 'ENOENT' })
})

test('offers Laravel environment suggestions only for a regular Laravel project manifest and artisan file', async (t) => {
  const { workspace, project } = await fixture(t)
  assert.equal(await detectProjectFramework(workspace, project), null)
  await fs.writeFile(path.join(project, 'composer.json'), JSON.stringify({ require: { 'laravel/framework': '^12.0' } }))
  assert.equal(await detectProjectFramework(workspace, project), null)
  await fs.writeFile(path.join(project, 'artisan'), '#!/usr/bin/env php\n')
  assert.equal(await detectProjectFramework(workspace, project), 'laravel')
  await fs.writeFile(path.join(project, 'composer.json'), '{invalid')
  assert.equal(await detectProjectFramework(workspace, project), null)
  await fs.writeFile(path.join(project, 'composer.json'), JSON.stringify({ require: { 'laravel/framework': '^12.0' } }))
  await fs.unlink(path.join(project, 'artisan'))
  await fs.symlink(path.join(project, 'composer.json'), path.join(project, 'artisan'))
  assert.equal(await detectProjectFramework(workspace, project), null)
})

async function ignoredFixture(t) {
  const data = await fixture(t)
  const git = (...args) => execFileSync('git', args, { cwd: data.workspace, stdio: 'ignore' })
  git('init', '-q')
  const ignore = path.join(data.workspace, '.gitignore')
  await fs.writeFile(ignore, '.env\n.env.*\n')
  await fs.writeFile(path.join(data.project, '.env.example'), 'APP_URL=\n')
  return { ...data, git, ignore }
}

const targets = { laravel: true, app: 8001, site: 3001, api: 8001, frontend: 3001, reverb: 8081 }

test('setup refuses unknown Git state, tracked paths, changed ignore rules, and non-development files', async t => {
  const { workspace, project, env, git, ignore } = await ignoredFixture(t)
  for (const name of ['.env.example', '.env.production', '.env.test', '.env.staging.local', '../.env', '.env.local\n']) {
    assert.equal((await setupEnvSafety(workspace, project, name, targets)).allowed, false)
    await assert.rejects(saveSetupEnv(workspace, project, [], null, name, targets))
  }
  const initial = await setupEnvSafety(workspace, project, '.env', targets)
  assert.equal(initial.allowed, true)
  await fs.writeFile(ignore, '!.env\n')
  assert.equal((await setupEnvSafety(workspace, project, '.env', targets)).allowed, false)
  await assert.rejects(saveSetupEnv(workspace, project, [], null, '.env', targets, initial.templateRevision))
  await assert.rejects(fs.access(env), { code: 'ENOENT' })
  await fs.writeFile(ignore, '.env\n')
  const saved = await saveEnv(workspace, project, 'APP_ENV=local\nAPP_URL=\n', null, '.env')
  git('add', '-f', 'project/.env')
  assert.equal((await setupEnvSafety(workspace, project, '.env', targets)).allowed, false)
  await assert.rejects(saveSetupEnv(workspace, project, ['APP_URL'], saved.revision, '.env', targets))
  assert.equal(await fs.readFile(env, 'utf8'), 'APP_ENV=local\nAPP_URL=\n')
  const other = await fixture(t)
  const existing = await saveEnv(other.workspace, other.project, 'APP_URL=\n', null)
  assert.equal((await setupEnvSafety(other.workspace, other.project, '.env', targets)).allowed, false)
  await assert.rejects(saveSetupEnv(other.workspace, other.project, ['APP_URL'], existing.revision, '.env', targets))
})

test('setup saves one ignored file at a time, retains conflicts and only retries unresolved work', async t => {
  const { workspace, project, env } = await ignoredFixture(t)
  const name = '.env.development.local'
  const variant = path.join(project, name)
  assert.equal((await setupEnvSafety(workspace, project, name, targets)).allowed, false)
  await fs.writeFile(variant, 'NODE_ENV="development"\n')
  const before = await setupEnvSafety(workspace, project, name, targets)
  assert.equal(before.allowed, true)
  const { templateRevision } = await setupEnvSafety(workspace, project, '.env', targets)
  const saved = await saveSetupEnv(workspace, project, ['APP_URL'], null, '.env', targets, templateRevision)
  await fs.writeFile(variant, '# external\nAPP_URL=\n')
  await assert.rejects(saveSetupEnv(workspace, project, ['APP_URL'], before.revision, name, targets), /changed on disk/)
  assert.equal(await fs.readFile(variant, 'utf8'), '# external\nAPP_URL=\n')
  const current = await setupEnvSafety(workspace, project, name, targets)
  await saveSetupEnv(workspace, project, ['APP_URL'], current.revision, name, targets)
  assert.equal((await readEnvVariant(workspace, project, '.env')).revision, saved.revision)
  if (process.platform !== 'win32') assert.equal((await fs.stat(env)).mode & 0o077, 0)
  assert.deepEqual((await fs.readdir(project)).sort(), ['.env', name, '.env.example'])
})

test('setup refuses linked, invalid, oversized and deployment files without exposing content', async t => {
  const { root, workspace, project, env } = await ignoredFixture(t)
  for (const content of ['APP_ENV=production\n', "export NODE_ENV='staging'\n", 'x'.repeat(256 * 1024), '\0']) {
    await fs.writeFile(env, content + 'PRIVATE_MARKER\n')
    const safety = await setupEnvSafety(workspace, project, '.env', targets)
    assert.equal(safety.allowed, false)
    assert.doesNotMatch(JSON.stringify(safety), /PRIVATE_MARKER/)
    const current = await readEnvVariant(workspace, project, '.env').catch(() => ({ revision: null }))
    await assert.rejects(saveSetupEnv(workspace, project, ['APP_URL'], current.revision, '.env', targets), error =>
      !error.message.includes('PRIVATE_MARKER'))
  }
  await fs.writeFile(env, 'APP_ENV=local\n')
  const current = await readEnvVariant(workspace, project, '.env')
  await assert.rejects(saveSetupEnv(workspace, project, 'APP_ENV=production\n', current.revision, '.env', targets))
  await fs.link(env, path.join(root, 'outside'))
  assert.equal((await setupEnvSafety(workspace, project, '.env', targets)).allowed, false)
  await assert.rejects(saveSetupEnv(workspace, project, ['APP_URL'], current.revision, '.env', targets))
  await fs.symlink(project, path.join(workspace, 'alias'), 'junction')
  assert.equal((await setupEnvSafety(workspace, path.join(workspace, 'alias'), '.env', targets)).allowed, false)
})

test('setup copies only reviewed template keys, never comments, defaults or secret values, and checks both revisions', async t => {
  const { workspace, project, env } = await ignoredFixture(t)
  const example = path.join(project, '.env.example')
  await fs.unlink(example)
  const missing = await setupEnvSafety(workspace, project, '.env', targets)
  assert.equal(missing.allowed, false)
  assert.match(missing.reason, /No \.env/)
  await assert.rejects(saveSetupEnv(workspace, project, [], null, '.env', targets))
  const source = '\uFEFF# PRIVATE_MARKER\r\nAPP_KEY=PRIVATE_MARKER\r\nOTHER=PRIVATE_MARKER # PRIVATE_MARKER\r\nAPP_URL=\r\nDUP=a\r\nDUP=b\r\n'
  await fs.writeFile(example, source)
  const draft = await setupEnvSafety(workspace, project, '.env', targets)
  assert.doesNotMatch(JSON.stringify(draft), /PRIVATE_MARKER/)
  assert.deepEqual(draft.review.keys, ['APP_KEY', 'OTHER', 'APP_URL'])
  assert.match(draft.review.warnings.join(' '), /duplicate keys.*APP_KEY.*database/)
  await assert.rejects(saveSetupEnv(workspace, project, ['APP_KEY'], null, '.env', targets, draft.templateRevision))
  await fs.writeFile(example, source + 'NEW_KEY=\r\n')
  await assert.rejects(saveSetupEnv(workspace, project, [], null, '.env', targets, draft.templateRevision), /changed on disk/)
  await assert.rejects(fs.access(env), { code: 'ENOENT' })
  const next = await setupEnvSafety(workspace, project, '.env', targets)
  await saveSetupEnv(workspace, project, ['APP_URL'], null, '.env', targets, next.templateRevision)
  assert.equal(await fs.readFile(env, 'utf8'), '\uFEFFAPP_KEY=\r\nOTHER=\r\nAPP_URL=http://127.0.0.1:8001\r\nNEW_KEY=\r\n')
  assert.equal(await fs.readFile(example, 'utf8'), source + 'NEW_KEY=\r\n')
})

test('main rejects raw replacement, protected keys and non-port targets, and preserves unrelated bytes', async t => {
  const { workspace, project, env } = await ignoredFixture(t)
  const source = '\uFEFF# local\r\n  export APP_URL = "http://localhost:8000"  # note\nAPP_KEY=PRIVATE_MARKER\n' +
    'DB_PORT=3306\nPORT=3000\nREVERB_SERVER_PORT=8080\nREVERB_HOST=remote\nREVERB_PORT=443\n' +
    'NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/\r\nVITE_API_URL=https://user:PRIVATE_MARKER@example.invalid\n' +
    'VITE_APP_URL=http://localhost:5173\nVITE_APP_URL=http://localhost:5174\nFRONTEND_URL="${URL}"'
  await fs.writeFile(env, source)
  const draft = await setupEnvSafety(workspace, project, '.env', targets)
  assert.doesNotMatch(JSON.stringify(draft), /PRIVATE_MARKER|remote|example\.invalid|localhost:8000/)
  assert.equal(draft.content, undefined)
  assert.equal(draft.build, undefined)
  assert.deepEqual(draft.review.changes, [
    { key: 'APP_URL', value: 'http://localhost:8001' },
    { key: 'NEXT_PUBLIC_API_URL', value: 'http://127.0.0.1:8001/api/' },
    { key: 'REVERB_SERVER_PORT', value: '8081' },
  ])
  for (const selection of ['APP_KEY=CHANGED', ['APP_KEY'], ['APP_URL', 'DB_PORT'], ['VITE_APP_URL'], ['VITE_API_URL'], ['REVERB_PORT'], ['APP_URL', 'APP_URL']]) {
    await assert.rejects(saveSetupEnv(workspace, project, selection, draft.revision, '.env', targets))
  }
  for (const bad of [{ app: '8001\nAPP_KEY=CHANGED' }, { app: NaN }, { app: 65536 }, { laravel: 'yes' }, { app: true }, { other: 1 }]) {
    const invalid = { ...targets, ...bad }
    assert.equal((await setupEnvSafety(workspace, project, '.env', invalid)).allowed, false)
    await assert.rejects(saveSetupEnv(workspace, project, ['APP_URL'], draft.revision, '.env', invalid))
  }
  assert.equal(await fs.readFile(env, 'utf8'), source)
  await saveSetupEnv(workspace, project, ['APP_URL', 'REVERB_SERVER_PORT'], draft.revision, '.env', targets)
  assert.equal(await fs.readFile(env, 'utf8'), source.replace('localhost:8000', 'localhost:8001').replace('PORT=8080', 'PORT=8081'))
  await fs.writeFile(env, 'APP_URL=http://localhost:8000\nAPP_URL=bad#value')
  const ambiguous = await setupEnvSafety(workspace, project, '.env', targets)
  assert.equal(ambiguous.review.blocked, true)
  await assert.rejects(saveSetupEnv(workspace, project, ['APP_URL'], ambiguous.revision, '.env', targets))
})
