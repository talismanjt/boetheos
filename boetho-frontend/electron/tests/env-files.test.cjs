const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { readEnv, saveEnv } = require('../env-files.cjs')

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
