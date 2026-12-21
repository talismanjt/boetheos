const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { readEnv, saveEnv, listEnvVariants, readEnvVariant, detectProjectFramework } = require('../env-files.cjs')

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
