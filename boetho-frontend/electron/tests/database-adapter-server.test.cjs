const test = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { openAdapter } = require('../database/adapter.cjs')
const { openDriver } = require('../database/adapter-driver.cjs')

// Opt in ONLY for disposable local servers. Provision boetho_test and a user
// with CREATE/DROP on it. BOETHO_TEST_{PG,MYSQL}_PORT enables the respective
// test. Optional _USER and _PASSWORD default to postgres/root and ''.
async function setupClient(engine, options) {
  if (engine === 'mysql') return require('mysql2/promise').createConnection({
    ...options, flags: '-LOCAL_FILES', connectTimeout: 4000,
  })
  const Client = require('pg/lib/client')
  const client = new Client({
    ...options, ssl: false, sslnegotiation: 'postgres', replication: 'false',
    application_name: 'Boetheos fixture', client_encoding: 'utf8', connectionTimeoutMillis: 4000,
    options: '-c search_path=pg_catalog -c statement_timeout=5000', password: () => options.password,
  })
  await client.connect()
  return client
}

for (const engine of ['pgsql', 'mysql']) {
  const pg = engine === 'pgsql'
  const prefix = pg ? 'BOETHO_TEST_PG' : 'BOETHO_TEST_MYSQL'
  const port = process.env[prefix + '_PORT']
  test(`${engine}: disposable catalog, reads, keysets, denied writes and bad login`, {
    skip: !port && `set ${prefix}_PORT to opt in`, timeout: 30000,
  }, async () => {
    assert.ok(/^[1-9]\d{0,4}$/.test(port) && Number(port) <= 65535)
    const options = {
      host: '127.0.0.1', port: Number(port), database: 'boetho_test',
      user: process.env[prefix + '_USER'] || (pg ? 'postgres' : 'root'),
      password: process.env[prefix + '_PASSWORD'] || '',
    }
    const config = { engine, ...options }
    const client = await setupClient(engine, options)
    const schema = pg ? 'public' : options.database
    const name = 'boetho_' + randomBytes(8).toString('hex')
    const child = `${schema}.${name}`, parent = child + '_parent'
    const table = { schema, name }
    const suffix = pg ? '' : ' ENGINE=InnoDB'
    try {
      await client.query(`CREATE TABLE ${parent} (a INT NOT NULL,b INT NOT NULL,PRIMARY KEY(b,a))${suffix}`)
      await client.query(`CREATE TABLE ${child} (
        a INT NOT NULL, b INT NOT NULL, queue VARCHAR(20) NOT NULL,
        api_token VARCHAR(40), payload JSON, photo ${pg ? 'BYTEA' : 'LONGBLOB'},
        PRIMARY KEY(b,a), FOREIGN KEY(b,a) REFERENCES ${parent}(b,a)
      )${suffix}`)
      await client.query(`CREATE INDEX ${name}_queue ON ${child}(queue,b)`)
      await client.query(`INSERT INTO ${parent} VALUES ${Array.from({ length: 205 },
        (_, i) => `(${i % 50},${Math.floor(i / 50)})`).join(',')}`)
      await client.query(`INSERT INTO ${child}
        SELECT a,b,'queue%_','never-show',${pg ? "json_build_object('n',repeat('a',20000)),decode('abcd','hex')"
          : "JSON_OBJECT('n',REPEAT('a',20000)),UNHEX('abcd')"} FROM ${parent}`)
      const adapter = await openAdapter(config)
      try {
        assert.ok(adapter.databases.includes(options.database))
        assert.ok(adapter.tables.some(t => t.schema === schema && t.name === name))
        const first = await adapter.read({ table })
        assert.equal(first.rows.length, 100)
        assert.deepEqual(first.columns.map(c => c.primary), [true, true, false, false, false, false])
        assert.equal(first.columns[2].nullable, false)
        assert.deepEqual(first.indexes.find(i => i.name === name + '_queue'),
          { name: name + '_queue', columns: ['queue', 'b'], unique: false })
        assert.deepEqual(first.relations, [{
          columns: ['b','a'], target: { schema, name: name + '_parent' }, targetColumns: ['b','a'],
        }])
        assert.match(first.warning, /truncated/)
        assert.doesNotMatch(first.warning, /stable/)
        assert.equal(first.rows[0][3], '[masked]')
        assert.equal(first.rows[0][5], '[binary]')
        assert.doesNotMatch(JSON.stringify(first), /never-show/)
        assert.ok(first.next)
        const second = await adapter.read({ table, cursor: first.next })
        assert.deepEqual(second.rows[0].slice(0, 2), ['0', '2'])
        const filtered = await adapter.read({ table, sort: { column: 'a', descending: true }, filters: [
          { column: 'b', op: 'gt', value: '3' }, { column: 'queue', op: 'contains', value: '%_' },
        ] })
        assert.equal(filtered.rows.length, 5)
        assert.equal(filtered.rows[0][0], '4')
        const literal = await adapter.read({ table, filters: [{ column: 'queue', op: 'eq', value: "' OR 1=1 --" }] })
        assert.deepEqual(literal.rows, [])
      } finally { await adapter.close() }
      const driver = await openDriver(config)
      try {
        await assert.rejects(driver.transaction(rows => rows(`DELETE FROM ${child} WHERE a=-1`)),
          { code: pg ? '25006' : 'ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION' })
      } finally { await driver.close() }
      await assert.rejects(openAdapter({ ...config, user: name, password: 'fixture-invalid' }), { code: 'DB_AUTH' })
    } finally {
      try {
        await client.query(`DROP TABLE IF EXISTS ${child}`)
        await client.query(`DROP TABLE IF EXISTS ${parent}`)
      } finally { await client.end() }
    }
  })
}
