const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { preview, sqliteFile, resolveConnection } = require('../database/settings.cjs')
const { createDatabaseManager } = require('../database/manager.cjs')

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'boetho test ')))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const db = new DatabaseSync(path.join(root, 'app.sqlite'))
  db.exec("CREATE TABLE jobs(id INTEGER PRIMARY KEY, queue TEXT); INSERT INTO jobs VALUES(1,'mail')")
  db.close()
  return root
}

test('preview omits secrets and stored passwords require the original target and revision', async t => {
  const root = await fixture(t)
  const file = path.join(root, '.env')
  const content = 'DB_CONNECTION=pgsql\nDB_HOST=localhost\nDB_DATABASE=demo\nDB_USERNAME=local\nDB_PASSWORD="fixture # value"\n'
  await fs.writeFile(file, content)
  const data = await preview(root, root, 1, '.env')
  assert.equal(data.password, undefined)
  assert.equal((await resolveConnection(root, root, data)).password, 'fixture # value')
  for (const changed of [{ port: 1111 }, { database: 'other' }, { host: 'example.com' }, { user: 'other' }]) {
    await assert.rejects(resolveConnection(root, root, { ...data, ...changed }))
  }
  assert.equal(await fs.readFile(file, 'utf8'), content)
  await fs.writeFile(file, content + '# revision\n')
  await assert.rejects(resolveConnection(root, root, data))
  for (const extra of ['DB_URL=postgres://host/db', 'DB_PORT=${PORT}', 'DB_HOST=localhost']) {
    await fs.writeFile(file, content + extra)
    await assert.rejects(preview(root, root, 1, '.env'))
  }
  await assert.rejects(preview(root, root, 1, '.env.example'))
})

test('SQLite rejects missing files, links, linked sidecars, traversal and the catalog', async t => {
  const root = await fixture(t)
  const file = path.join(root, 'app.sqlite')
  await fs.symlink(file, path.join(root, 'link'))
  for (const name of ['link', 'missing', '../app.sqlite', 'file:app.sqlite', ':memory:']) {
    await assert.rejects(sqliteFile(root, name))
  }
  await assert.rejects(sqliteFile(root, file, file))
  await fs.symlink(file, file + '-wal')
  await assert.rejects(sqliteFile(root, file))
  await fs.link(file, path.join(root, 'hardlink'))
  await assert.rejects(sqliteFile(root, 'hardlink'))
})

test('worker returns bounded rows, rejects stale IDs and cancels outstanding requests', async t => {
  const root = await fixture(t)
  const config = { engine: 'sqlite', database: 'app.sqlite' }
  const db = createDatabaseManager(async () => root)
  t.after(() => db.disconnect())
  const opening = db.connect(root, config)
  await db.disconnect(root)
  await assert.rejects(opening, /cancelled/)
  const { id, tables } = await db.connect(root, config)
  const query = { table: tables[0] }
  assert.deepEqual((await db.read(root, id, query)).rows, [['1', 'mail']])
  assert.throws(() => db.read('other', id, query))
  assert.throws(() => db.change(root, id, 'other'))
  const pending = assert.rejects(db.read(root, id, query), /closed/)
  await db.disconnect(root, id)
  await pending
  assert.throws(() => db.read(root, id, query))
})
