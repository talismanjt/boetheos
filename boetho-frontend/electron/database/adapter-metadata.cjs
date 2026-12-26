const { BrowserError } = require('./adapter-driver.cjs')

function bounded(rows, max) {
  if (rows.length > max || rows.some(row => row.some(value => typeof value === 'string' && value.length > 512)))
    throw new BrowserError('DB_LIMIT', 'Too many objects or oversized identifiers for the database browser.')
  return rows
}

// Use the same eligibility rules for discovery and for every subsequent read.
const baseTables = {
  sqlite: `SELECT schema, name FROM pragma_table_list()
    WHERE schema='main' AND type='table' AND name NOT GLOB 'sqlite_*'`,
  pgsql: `SELECT n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE c.relkind='r' AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    AND has_schema_privilege(n.oid, 'USAGE') AND has_table_privilege(c.oid, 'SELECT')`,
  mysql: `SELECT table_schema,table_name FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_type='BASE TABLE' AND engine IN ('InnoDB','MyISAM','MEMORY')`,
}

function eligible(engine, table, bind) {
  const [schema, name] = {
    sqlite: ['schema', 'name'], pgsql: ['n.nspname', 'c.relname'], mysql: ['table_schema', 'table_name'],
  }[engine]
  return `${baseTables[engine]} AND ${schema}=${bind(table.schema)} AND ${name}=${bind(table.name)}`
}

async function catalog(engine, rows) {
  let databases
  if (engine === 'sqlite') {
    databases = [['main']]
  } else if (engine === 'pgsql') {
    databases = await rows(`SELECT datname FROM pg_database
      WHERE datallowconn AND NOT datistemplate AND has_database_privilege(oid, 'CONNECT')
      ORDER BY datname LIMIT 513`)
  } else {
    databases = await rows(`SELECT schema_name FROM information_schema.schemata
      WHERE schema_name NOT IN ('information_schema','performance_schema','mysql','sys')
      ORDER BY 1 LIMIT 513`)
  }
  const tables = await rows(`${baseTables[engine]} ORDER BY 1,2 LIMIT 2001`)
  return {
    databases: bounded(databases, 512).map(([name]) => name),
    tables: bounded(tables, 2000).map(([schema, name]) => ({ schema, name })),
  }
}

// Each engine returns columns in display order, indexes in key order and one
// row per FK pair (including composite and implicit SQLite references).
async function sqlite(rows, { name }) {
  const columns = await rows(`SELECT name, type, "notnull", pk FROM pragma_table_xinfo(?, 'main')
    WHERE hidden<>1 ORDER BY cid LIMIT 129`, [name])
  const indexes = await rows(`SELECT i.name, i."unique", k.name, i.origin='pk', i.partial, k.coll
    FROM pragma_index_list(?, 'main') i JOIN pragma_index_xinfo(i.name, 'main') k
    WHERE k."key"=1 ORDER BY i.seq,k.seqno LIMIT 513`, [name])
  // INTEGER PRIMARY KEY aliases the rowid except when backed by its own index.
  if (!indexes.some(index => index[3])) {
    for (const column of columns) if (column[3] && /^integer$/i.test(column[1])) column[2] = 1
  }
  const relations = await rows(`SELECT f.id,f."from",'main',f."table",coalesce(f."to",a.name)
    FROM pragma_foreign_key_list(?, 'main') f
    LEFT JOIN pragma_table_info(f."table", 'main') a ON f."to" IS NULL AND a.pk=f.seq+1
    ORDER BY f.id,f.seq LIMIT 513`, [name])
  return { columns, indexes, relations }
}

async function postgres(rows, { schema, name }) {
  const table = `FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid`
  const match = `WHERE n.nspname=$1 AND c.relname=$2 AND c.relkind='r'`
  const values = [schema, name]
  const columns = await rows(`SELECT a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,
      array_position(p.conkey,a.attnum),coalesce(nullif(t.typbasetype,0),t.oid) IN (17,1001)
    ${table} JOIN pg_attribute a ON a.attrelid=c.oid JOIN pg_type t ON a.atttypid=t.oid
    LEFT JOIN pg_constraint p ON p.conrelid=c.oid AND p.contype='p'
    ${match} AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum LIMIT 129`, values)
  const indexes = await rows(`SELECT d.relname,i.indisunique,a.attname,i.indisprimary,
      i.indpred IS NOT NULL OR NOT i.indisvalid
    ${table} JOIN pg_index i ON i.indrelid=c.oid JOIN pg_class d ON d.oid=i.indexrelid
    CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(num,seq)
    LEFT JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.num
    ${match} AND k.seq<=i.indnkeyatts ORDER BY i.indexrelid,k.seq LIMIT 513`, values)
  const relations = await rows(`SELECT f.oid,a.attname,s.nspname,d.relname,b.attname
    ${table} JOIN pg_constraint f ON f.conrelid=c.oid
    JOIN pg_class d ON f.confrelid=d.oid JOIN pg_namespace s ON s.oid=d.relnamespace
    CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,seq)
    JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.src
    JOIN pg_attribute b ON b.attrelid=d.oid AND b.attnum=k.dst
    ${match} AND f.contype='f' ORDER BY f.oid,k.seq LIMIT 513`, values)
  return { columns, indexes, relations }
}

async function mysql(rows, { schema, name }) {
  const match = `WHERE table_schema=? AND table_name=?`
  const values = [schema, name]
  const columns = await rows(`SELECT column_name,data_type,is_nullable='NO',column_key='PRI'
    FROM information_schema.columns ${match} ORDER BY ordinal_position LIMIT 129`, values)
  const indexes = await rows(`SELECT index_name,non_unique=0,column_name,index_name='PRIMARY',0
    FROM information_schema.statistics ${match} ORDER BY index_name,seq_in_index LIMIT 513`, values)
  const relations = await rows(`SELECT constraint_name,column_name,referenced_table_schema,
      referenced_table_name,referenced_column_name FROM information_schema.key_column_usage
    ${match} AND referenced_table_name IS NOT NULL ORDER BY constraint_name,ordinal_position LIMIT 513`, values)
  return { columns, indexes, relations }
}

async function describe(engine, rows, table) {
  const raw = await ({ sqlite, pgsql: postgres, mysql })[engine](rows, table)
  if (!raw.columns.length) throw new BrowserError('DB_SCHEMA', 'Table unavailable. Reconnect to refresh the schema.')
  const columns = bounded(raw.columns, 128).map(([name, type, notNull, pk, binary]) => ({
    name, type, primary: !!Number(pk), nullable: !Number(notNull),
    binary: !!binary || /^(?:(?:tiny|medium|long)?blob|(?:var)?binary|bit|geometry|point|linestring|polygon|multi\w+|geomcollection|geometrycollection)\b/i.test(type),
  }))
  const indexes = new Map(), relations = new Map()
  for (const [name, unique, column, primary, partial, collation] of bounded(raw.indexes, 512)) {
    if (!indexes.has(name)) indexes.set(name, {
      name, unique: !!Number(unique), columns: [], collations: [], primary: !!Number(primary), partial: !!Number(partial),
    })
    indexes.get(name).columns.push(column ?? '(expression)')
    indexes.get(name).collations.push(collation)
    if (column === null) indexes.get(name).partial = true
  }
  for (const [id, column, schema, name, target] of bounded(raw.relations, 512)) {
    if (!relations.has(id)) relations.set(id, { columns: [], target: { schema, name }, targetColumns: [] })
    relations.get(id).columns.push(column)
    relations.get(id).targetColumns.push(target)
  }
  const keys = [...indexes.values()]
  const primary = keys.find(index => index.primary) ?? {
    columns: columns.filter(c => c.primary).map(c => c.name), collations: [],
  }
  const candidates = [primary, ...keys.filter(i => !i.primary && i.unique && !i.partial)]
  return {
    columns, candidates, indexes: keys.map(({ name, unique, columns }) => ({ name, unique, columns })),
    relations: [...relations.values()].filter(r => r.targetColumns.every(name => name !== null)),
  }
}

module.exports = { catalog, describe, eligible }
