const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { walk, readDocument, saveDocument } = require('../workspace-files.cjs')

async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'boetheos-docs-'))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  const root = path.join(temp, 'workspace')
  await fs.mkdir(path.join(root, 'docs'), { recursive: true })
  await fs.writeFile(path.join(root, 'docs', 'guide.md'), '# Workspace guide\r\n')
  return { temp, root }
}

test('documents skip hidden, generated, and linked entries', async (t) => {
  const { temp, root } = await fixture(t)
  const outside = path.join(temp, 'outside.md')
  await fs.writeFile(outside, '# Private')
  await fs.writeFile(path.join(root, '.hidden.md'), '# Hidden')
  await fs.mkdir(path.join(root, 'vendor'))
  await fs.writeFile(path.join(root, 'vendor', 'dependency.md'), '# Dependency')
  await fs.symlink(outside, path.join(root, 'linked.md'))
  const catalog = await walk(root, { docs: true })
  assert.deepEqual(catalog.entries.map((entry) => entry.path), ['docs/guide.md'])
  await assert.rejects(readDocument(root, 'linked.md'), /regular Markdown/)
  await assert.rejects(readDocument(root, '../outside.md'), /select a markdown/i)
  await assert.rejects(readDocument(root, 'docs\\guide.md'), /select a markdown/i)
  if (process.platform !== 'win32') {
    await fs.symlink(temp, path.join(root, 'alias'))
    await assert.rejects(readDocument(root, 'alias/outside.md'), /regular workspace/)
  }
})

test('Markdown saves exact text once and preserves external changes', async (t) => {
  const { root } = await fixture(t)
  const file = path.join(root, 'docs', 'guide.md')
  const first = await readDocument(root, 'docs/guide.md')
  const drafts = ['# Formatted\r\n\r\n**Beta**\r\n', '# Alternate\r\n\r\n**Draft**\r\n']
  const updates = await Promise.allSettled([
    saveDocument(root, 'docs/guide.md', drafts[0], first.revision),
    saveDocument(root, 'docs/guide.md', drafts[1], first.revision),
  ])
  const winner = updates.findIndex(({ status }) => status === 'fulfilled')
  assert.notEqual(winner, -1)
  assert.equal(updates[1 - winner].status, 'rejected')
  assert.match(updates[1 - winner].reason.message, /changed on disk/)
  assert.equal(await fs.readFile(file, 'utf8'), drafts[winner])
  await fs.writeFile(file, 'Written elsewhere')
  await assert.rejects(saveDocument(root, 'docs/guide.md', 'Stale', updates[winner].value.revision), /changed on disk/)
  assert.equal(await fs.readFile(file, 'utf8'), 'Written elsewhere')
})
