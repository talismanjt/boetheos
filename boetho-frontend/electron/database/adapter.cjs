const { randomUUID, createHash } = require('node:crypto')
const { openDriver, BrowserError, safeError } = require('./adapter-driver.cjs')
const { catalog, describe, eligible } = require('./adapter-metadata.cjs')

const PAGE = 100
const MAX_OFFSET = 10000
const MASK = '[masked]'
const BINARY = '[binary]'
const sensitive = /password|passwd|passphrase|pwd|secret|token|(?:api|private|access|auth|signing|encryption)[_ -]?key|credential|authorization|cookie|session[_ -]?(id|key)|recovery[_ -]?codes?|^(?:pass|pin|otp|cvv)$/i

function invalid() {
  throw new BrowserError('DB_QUERY', 'Invalid table, sort or filter. Masked and binary fields cannot be queried.')
}

function record(value, allowed) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).some(key => !allowed.includes(key))) invalid()
}

function validate(request, tables) {
  record(request, ['table', 'sort', 'filters', 'cursor'])
  const { table, sort, filters = [], cursor } = request
  record(table, ['schema', 'name'])
  const selected = tables.find(t => t.schema === table.schema && t.name === table.name)
  if (!selected || !Array.isArray(filters) || filters.length > 16) invalid()
  if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length !== 36)) invalid()
  if (sort !== undefined) {
    record(sort, ['column', 'descending'])
    if (typeof sort.column !== 'string' || sort.column.length > 512 || typeof sort.descending !== 'boolean') invalid()
  }
  for (const filter of filters) {
    record(filter, ['column', 'op', 'value'])
    const { column, op, value } = filter
    if (typeof column !== 'string' || column.length > 512 || !['eq','lt','gt','contains','null','notNull'].includes(op))
      invalid()
    if (value !== undefined || !['null', 'notNull'].includes(op)) {
      if (typeof value !== 'string' || value.length > 4096 || value.includes('\0')) invalid()
    }
  }
  return { table: selected, sort, filters, cursor }
}

function projection(engine, column, field, limit) {
  if (sensitive.test(column.name)) return `'${MASK}'`
  if (column.binary) return `CASE WHEN ${field} IS NULL THEN NULL ELSE '${BINARY}' END`
  // Truncate in the engine, not after copying a whole JSON document or blob to JS.
  if (engine === 'pgsql') return `left(${field}::text,${limit})`
  if (engine === 'mysql') return `LEFT(CAST(${field} AS CHAR CHARACTER SET utf8mb4),${limit})`
  return `CASE typeof(${field}) WHEN 'blob' THEN '${BINARY}' WHEN 'text' THEN substr(${field},1,${limit}) ELSE ${field} END`
}

async function page(engine, rows, request, cursors) {
  const { table, sort, filters, cursor } = request
  const args = []
  const bind = value => {
    args.push(value)
    return engine === 'pgsql' ? `$${args.length}` : '?'
  }
  const guard = eligible(engine, table, bind)
  const matches = await rows(guard, args)
  if (!matches.some(([schema, name]) => schema === table.schema && name === table.name))
    throw new BrowserError('DB_SCHEMA', 'Table unavailable. Reconnect to refresh the schema.')
  // SQLite keeps the same snapshot until rollback. Server catalogs can change
  // between statements, so also gate the data SELECT on current eligibility.
  const where = engine === 'sqlite' ? [] : [`EXISTS (${guard})`]
  if (engine === 'sqlite') args.length = 0
  const { columns, indexes, relations, candidates } = await describe(engine, rows, table)
  const quote = engine === 'mysql' ? '`' : '"'
  const id = name => quote + name.replaceAll(quote, quote + quote) + quote
  const usable = name => columns.some(c => c.name === name && !c.binary && !sensitive.test(name))
  const field = name => {
    if (!usable(name)) invalid()
    return id(name)
  }
  const queried = new Set(filters.map(f => f.column))
  if (sort) queried.add(sort.column)
  if (engine === 'sqlite') {
    // A TEXT declaration does not prevent SQLite from storing binary values.
    for (const name of queried) where.push(`typeof(${field(name)}) <> 'blob'`)
  }
  where.push(...filters.map(({ column, op, value }) => {
    const sql = field(column)
    if (op === 'null') return `${sql} IS NULL`
    if (op === 'notNull') return `${sql} IS NOT NULL`
    if (op === 'contains') {
      if (engine === 'pgsql') return `strpos(${sql}::text,${bind(value)})>0`
      if (engine === 'mysql') return `INSTR(CAST(${sql} AS CHAR),${bind(value)})>0`
      return `CASE WHEN typeof(${sql}) <> 'blob' THEN instr(CAST(${sql} AS TEXT),${bind(value)})>0 END`
    }
    return `${sql} ${{ eq: '=', gt: '>', lt: '<' }[op]} ${bind(value)}`
  }))
  const nonNull = name => columns.some(c => c.name === name && !c.nullable)
  const key = candidates.find(({ columns, collations, partial }) =>
    !partial && columns.length && columns.every(n => usable(n) && nonNull(n)) &&
    (engine !== 'sqlite' || collations.every(c => /^(binary|nocase|rtrim)$/i.test(c))))
  const order = sort ? [{ name: sort.column, sql: field(sort.column) }] : []
  key?.columns.forEach((name, i) => {
    let sql = field(name)
    const collation = key.collations[i]
    if (engine === 'sqlite' && collation) {
      // Mask runtime blobs in implicit keys too, without dropping unfiltered
      // rows. INTEGER PRIMARY KEY (no backing index) stays a direct rowid seek.
      if (!queried.has(name)) sql = `CASE WHEN typeof(${sql})='blob' THEN x'' ELSE ${sql} END`
      // Preserve the requested sort, but break any ties using the actual
      // unique index collation. The seek predicate must use that same order.
      sql += ` COLLATE ${id(collation)}`
    }
    if (!order.some(entry => entry.sql === sql)) order.push({ name, sql })
  })
  const direction = sort?.descending ? 'DESC' : 'ASC'
  const orderBy = order.map(({ sql }) => `${sql} ${direction}`).join(',')
  const fingerprint = createHash('sha256').update(JSON.stringify([table, direction, order, filters, columns])).digest('hex')
  const previous = cursors.get(cursor)
  if (cursor && previous?.fingerprint !== fingerprint)
    throw new BrowserError('DB_CURSOR', 'Page expired or query changed. Refresh from the first page.')
  if (previous?.values) {
    where.push(`(${order.map(entry => entry.sql).join(',')}) ${sort?.descending ? '<' : '>'} (${previous.values.map(bind).join(',')})`)
  }

  const limit = Math.min(8192, Math.floor(32768 / columns.length))
  const select = columns.map(c => projection(engine, c, id(c.name), limit + 1))
  const offset = previous?.offset ?? 0
  const sql = [
    `SELECT ${select.join(',')} FROM ${engine === 'pgsql' ? 'ONLY ' : ''}${id(table.schema)}.${id(table.name)}`,
    where.length ? `WHERE ${where.join(' AND ')}` : '',
    orderBy ? `ORDER BY ${orderBy}` : '',
    `LIMIT ${PAGE + 1}`,
    previous?.values || !offset ? '' : `OFFSET ${offset}`,
  ].join(' ')
  const result = await rows(sql, args, true)
  const warnings = []
  let next
  const positions = order.map(({ name }) => columns.findIndex(c => c.name === name))
  if (!key || result.some(row => positions.some(i => row[i] === BINARY)))
    warnings.push('No stable visible key. Row order may change between pages.')
  if (result.length > PAGE) {
    const values = positions.map(i => result[PAGE - 1][i])
    // Never seek on a lossy preview or nullable sort. Bound OFFSET in that case
    // and on keyless tables. Only an opaque session token crosses IPC.
    const seek = key && order.every(({ name }) => nonNull(name)) && values.every(value =>
      value !== null && value !== BINARY && String(value).length <= limit &&
      !String(value).includes('\0') && !String(value).includes('\uFFFD'))
    if (seek || offset + PAGE < MAX_OFFSET) {
      next = randomUUID()
      if (cursors.size >= 128) cursors.delete(cursors.keys().next().value)
      cursors.set(next, { fingerprint, offset: offset + PAGE, values: seek ? values : undefined })
    } else warnings.push('Preview limit reached. Narrow the results with a filter.')
  }
  let clipped = false
  const preview = result.slice(0, PAGE).map(row => row.map(value => {
    if (value === null) return null
    const text = String(value)
    if (text.length <= limit) return text
    clipped = true
    return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '') + '…'
  }))
  if (clipped) warnings.push('Long values truncated in this preview.')
  return {
    columns: columns.map(({ name, type, primary, nullable }) => ({ name, type, primary, nullable })),
    indexes, relations, rows: preview, next, warning: warnings.join(' ') || undefined,
  }
}

async function openAdapter(config) {
  let driver
  try {
    driver = await openDriver(config)
    const { engine } = driver
    const { databases, tables } = await driver.transaction(rows => catalog(engine, rows))
    const cursors = new Map()
    let closed = false, busy = false
    return {
      databases, tables,
      async read(request) {
        if (closed || busy) throw new BrowserError('DB_SESSION', 'Connection closed or busy. Retry the request.')
        busy = true
        try {
          const query = validate(request, tables)
          return await driver.transaction(rows => page(engine, rows, query, cursors))
        } catch (error) {
          throw safeError(error)
        } finally {
          busy = false
        }
      },
      async close() {
        if (closed) return
        closed = true
        cursors.clear()
        try { await driver.close() } catch (error) { throw safeError(error) }
      },
    }
  } catch (error) {
    if (driver) await Promise.resolve().then(driver.close).catch(() => {})
    throw safeError(error, true)
  }
}

module.exports = { openAdapter }
