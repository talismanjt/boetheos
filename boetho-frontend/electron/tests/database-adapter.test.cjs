const test = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { openAdapter } = require('../database/adapter.cjs')
const { openDriver, safeError } = require('../database/adapter-driver.cjs')

function fixture(t, sql) {
  const dir = mkdtempSync(join(tmpdir(), 'boetho-db-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const database = join(dir, 'fixture.sqlite')
  const db = new DatabaseSync(database)
  try { db.exec(sql) } finally { db.close() }
  return { engine: 'sqlite', database }
}

async function browser(t, sql) {
  const db = await openAdapter(fixture(t, sql))
  t.after(() => db.close())
  return db
}

const table = { schema: 'main', name: 'events' }

test('SQLite opens read-only, enforces query_only, and refuses to create a missing file', async t => {
  const config = fixture(t, 'CREATE TABLE events(id integer primary key)')
  const driver = await openDriver(config)
  try {
    await driver.transaction(async rows => {
      assert.deepEqual(await rows('PRAGMA query_only'), [[1]])
      assert.deepEqual(await rows('PRAGMA trusted_schema'), [[0]])
      await assert.rejects(rows('INSERT INTO events VALUES (1)'), /readonly/)
      await rows('PRAGMA query_only=OFF')
      await assert.rejects(rows('INSERT INTO events VALUES (2)'), /readonly/)
    })
  } finally { await driver.close() }
  await assert.rejects(openAdapter({ ...config, database: config.database + '.missing' }), { code: 'DB_SCHEMA' })
  const db = await openAdapter(config)
  assert.deepEqual((await db.read({ table })).rows, [])
  await db.close()
  await db.close()
  await assert.rejects(db.read({ table }), { code: 'DB_SESSION' })
})

test('SQLite preserves typed values, masks secrets, bounds previews and skips views', async t => {
  const db = await browser(t, `
    CREATE TABLE events(id INTEGER PRIMARY KEY, empty, missing, n, secretKey, api_key, remember_token,
      password_hash, accessToken, payload JSON, photo BLOB, other);
    CREATE VIEW log AS SELECT * FROM events;
    INSERT INTO events VALUES(9223372036854775807, '', NULL, 0, 'sensitive', 'sensitive', 'sensitive',
      'sensitive', 'sensitive', json_object('large',printf('%.*c',500000,'x')), zeroblob(10000000), x'1234');
  `)
  assert.deepEqual(db.databases, ['main'])
  assert.deepEqual(db.tables, [table])
  const result = await db.read({ table })
  assert.deepEqual(result.columns[0], { name: 'id', type: 'INTEGER', primary: true, nullable: false })
  assert.deepEqual(result.rows[0].slice(0, 4), ['9223372036854775807', '', null, '0'])
  assert.deepEqual(result.rows[0].slice(4, 9), Array(5).fill('[masked]'))
  assert.deepEqual(result.rows[0].slice(-2), ['[binary]', '[binary]'])
  assert.match(result.rows[0][9], /…$/)
  assert.match(result.warning, /truncated/)
  assert.ok(JSON.stringify(result).length < 10000)
  assert.doesNotMatch(JSON.stringify(result), /sensitive/)
})

test('SQLite rechecks the catalog on every page and refuses a replacement view', async t => {
  const config = fixture(t, `
    CREATE TABLE events(id INTEGER PRIMARY KEY, password TEXT);
    WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM s WHERE i<101)
      INSERT INTO events SELECT i,'not-visible' FROM s;
  `)
  const db = await openAdapter(config)
  t.after(() => db.close())
  const { next } = await db.read({ table })
  assert.ok(next)
  const writer = new DatabaseSync(config.database)
  try {
    writer.exec(`ALTER TABLE events RENAME TO original;
      CREATE VIEW events AS SELECT id, password AS label FROM original`)
  } finally { writer.close() }
  await assert.rejects(db.read({ table }), { code: 'DB_SCHEMA' })
  await assert.rejects(db.read({ table, cursor: next }), { code: 'DB_SCHEMA' })
})

test('SQLite excludes BLOB storage in TEXT from filters and explicit sorting without hiding unsorted rows', async t => {
  const db = await browser(t, `
    CREATE TABLE events(id INTEGER PRIMARY KEY, label TEXT);
    INSERT INTO events(label) VALUES ('alpha'),(CAST('alpha-hidden' AS BLOB)),('beta'),(NULL);
  `)
  const ids = async query => (await db.read({ table, ...query })).rows.map(row => row[0])
  assert.deepEqual(await ids({}), ['1', '2', '3', '4'])
  for (const [op, value, expected] of [
    ['contains', 'hidden', []], ['contains', 'alpha', ['1']], ['gt', 'a', ['1', '3']],
    ['lt', 'z', ['1', '3']], ['eq', 'alpha', ['1']], ['null', undefined, ['4']],
    ['notNull', undefined, ['1', '3']],
  ]) assert.deepEqual(await ids({ filters: [{ column: 'label', op, value }] }), expected)
  assert.deepEqual(await ids({ sort: { column: 'label', descending: true } }), ['3', '1', '4'])
})

test('SQLite masks BLOBs in an implicit key without ordering rows by their bytes', async t => {
  const db = await browser(t, `
    CREATE TABLE events(label TEXT NOT NULL UNIQUE, marker TEXT);
    INSERT INTO events VALUES (x'FF','first'),(x'01','second');
  `)
  const result = await db.read({ table })
  assert.deepEqual(result.rows, [['[binary]', 'first'], ['[binary]', 'second']])
  assert.match(result.warning, /No stable/)
  assert.deepEqual((await db.read({ table, sort: { column: 'label', descending: false } })).rows, [])
})

test('SQLite pagination respects unique index collation across case-insensitive page boundaries', async t => {
  const db = await browser(t, `
    CREATE TABLE events(label TEXT NOT NULL COLLATE NOCASE);
    CREATE UNIQUE INDEX labels ON events(label COLLATE BINARY);
    WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM s WHERE i<99)
      INSERT INTO events SELECT printf('%03d',i) FROM s;
    INSERT INTO events VALUES ('a'),('A');
  `)
  for (const sort of [undefined, { column: 'label', descending: false }]) {
    const first = await db.read({ table, sort })
    assert.equal(first.rows.length, 100)
    assert.ok(first.next)
    const second = await db.read({ table, sort, cursor: first.next })
    assert.deepEqual([first.rows.at(-1)[0], ...second.rows.flat()].sort(), ['A', 'a'])
    assert.equal(second.next, undefined)
  }
})

test('SQLite follows composite implicit foreign keys and keysets even with tied descending sorts', async t => {
  const db = await browser(t, `
    CREATE TABLE parent(a INTEGER, b INTEGER, PRIMARY KEY(b,a)) WITHOUT ROWID;
    CREATE TABLE events(a INTEGER NOT NULL, b INTEGER NOT NULL, bucket INTEGER NOT NULL,
      PRIMARY KEY(b,a), FOREIGN KEY(b,a) REFERENCES parent);
    CREATE INDEX bucket_idx ON events(bucket,a);
    WITH RECURSIVE s(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM s WHERE i<204)
      INSERT INTO parent SELECT i%50,i/50 FROM s;
    INSERT INTO events SELECT a,b,42 FROM parent;
  `)
  const request = { table, sort: { column: 'bucket', descending: true } }
  const first = await db.read(request)
  assert.deepEqual(first.relations, [{
    columns: ['b', 'a'], target: { schema: 'main', name: 'parent' }, targetColumns: ['b', 'a'],
  }])
  assert.deepEqual(first.indexes.find(i => i.name === 'bucket_idx'),
    { name: 'bucket_idx', columns: ['bucket', 'a'], unique: false })
  assert.equal(first.warning, undefined)
  assert.equal(first.rows.length, 100)
  assert.ok(first.next)
  const second = await db.read({ ...request, cursor: first.next })
  const third = await db.read({ ...request, cursor: second.next })
  assert.equal(third.next, undefined)
  assert.deepEqual([...first.rows, ...second.rows, ...third.rows].map(([a, b]) => +a + 50 * b),
    Array.from({ length: 205 }, (_, i) => 204 - i))
  await assert.rejects(db.read({ table, cursor: first.next }), { code: 'DB_CURSOR' })
})

test('Validates identifiers, binds literals and rejects forged reads and secret or binary predicates', async t => {
  const db = await browser(t, `
    CREATE TABLE "odd""table"("odd""column" TEXT, n INTEGER, password TEXT, picture BLOB);
    INSERT INTO "odd""table" VALUES ('x%_'' OR 1=1 --',12,'sensitive',NULL), ('x',2,'other',NULL), (NULL,1,NULL,NULL);
  `)
  const [name] = db.tables
  const read = (...filters) => db.read({ table: name, filters })
  const column = 'odd"column'
  assert.equal((await read({ column, op: 'contains', value: "%_' OR 1=1 --" })).rows.length, 1)
  assert.equal((await read({ column, op: 'eq', value: "' OR 1=1 --" })).rows.length, 0)
  assert.equal((await read({ column, op: 'null' })).rows.length, 1)
  assert.equal((await read({ column, op: 'notNull' }, { column: 'n', op: 'lt', value: '12' })).rows.length, 1)
  assert.equal((await read({ column: 'n', op: 'gt', value: '2' })).rows[0][1], '12')
  for (const filter of [
    { column, op: 'eq', value: ['invalid'] }, { column, op: 'eq', value: 'x'.repeat(4097) },
    { column, op: 'constructor' }, { column: 'password', op: 'eq', value: 'sensitive' },
    { column: 'picture', op: 'null' }, { column: 'x; DELETE FROM events', op: 'null' },
  ]) await assert.rejects(read(filter), { code: 'DB_QUERY' })
  for (const query of [
    { table }, { table: name, sql: 'UPDATE' }, { table: name, cursor: '-1' },
    { table: name, sort: { column: 'password', descending: true } },
    { table: name, sort: { column, descending: 'DESC' } },
    { table: name, filters: Array(17).fill({ column, op: 'null' }) },
  ]) await assert.rejects(db.read(query), { code: 'DB_QUERY' })
})

test('Keyless tables use bounded offsets and flag unstable ordering; partial unique indexes cannot be keys', async t => {
  const db = await browser(t, `
    CREATE TABLE events(n INTEGER NOT NULL);
    CREATE UNIQUE INDEX partial_idx ON events(n) WHERE n<0;
    WITH RECURSIVE s(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM s WHERE i<10001)
      INSERT INTO events SELECT i FROM s;
  `)
  let result = await db.read({ table })
  assert.match(result.warning, /No stable/)
  for (let i = 1; i < 100; i++) {
    assert.ok(result.next)
    result = await db.read({ table, cursor: result.next })
    assert.equal(result.rows[0][0], String(i * 100))
  }
  assert.equal(result.next, undefined)
  assert.match(result.warning, /limit reached/)
})

test('One million SQLite rows: first 100 by indexed key after connection under 1s', async t => {
  const db = await browser(t, `
    CREATE TABLE events(id INTEGER PRIMARY KEY, queue TEXT NOT NULL);
    WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM s WHERE i<1000000)
      INSERT INTO events SELECT i,'default' FROM s;
  `)
  const start = performance.now()
  const first = await db.read({ table })
  const elapsed = performance.now() - start
  t.diagnostic(`SQLite ${process.platform}/${process.arch}, Node ${process.version}: ${elapsed.toFixed(2)} ms`)
  assert.ok(elapsed < 1000)
  assert.equal(first.rows.length, 100)
  assert.equal(first.rows[0][0], '1')
  assert.equal((await db.read({ table, cursor: first.next })).rows[0][0], '101')
  assert.equal((await db.read({ table, sort: { column: 'id', descending: true } })).rows[0][0], '1000000')
})

test('Rejects remote hosts, sockets, URLs and non-literal connection details without dialing', async () => {
  for (const engine of ['mysql', 'pgsql']) {
    const base = { engine, user: 'demo', database: 'demo', port: 5555, host: 'localhost' }
    for (const patch of [
      { host: undefined }, { host: '/var/run' }, { host: 'localhost.' }, { host: 'example.org' },
      { host: '127.0.0.1:1234' }, { database: 'postgresql://example.org' }, { user: '' },
      { password: {} }, { port: 65536 }, { port: '5555' },
    ]) await assert.rejects(openAdapter({ ...base, ...patch }), { code: 'DB_CONFIG' })
  }
  for (const code of ['28P01', 'ER_ACCESS_DENIED_ERROR', '42501', '42P01', 'ECONNREFUSED', 'UNKNOWN']) {
    const error = safeError({ code, message: 'sensitive data' })
    assert.doesNotMatch(String(error), /sensitive/)
    assert.match(error.code, /^DB_/)
  }
})
