// Worker-private. Only adapter.cjs exposes operations to the connection manager.
const { isAbsolute } = require('node:path')

class BrowserError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

// Never propagate server messages: they can contain SQL, parameter values or paths.
function safeError(error, opening = false) {
  if (error instanceof BrowserError) return error
  const code = error?.code
  if (['MODULE_NOT_FOUND', 'ERR_UNKNOWN_BUILTIN_MODULE'].includes(code))
    return new BrowserError('DB_DRIVER', 'The database driver is unavailable.')
  if (['ECONNREFUSED', 'ECONNRESET', 'EPIPE'].includes(code))
    return new BrowserError('DB_REFUSED', 'Database connection refused or lost. Check the local server and port.')
  if (['PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED', 'MYSQL_CLEAR_PASSWORD_NOT_ENABLED', 'AUTH_SWITCH_PLUGIN_ERROR'].includes(code))
    return new BrowserError('DB_AUTH', 'MySQL requested an authentication method unavailable in local-only mode.')
  if (['28P01', '28000', 'ER_ACCESS_DENIED_ERROR', 'ER_ACCESS_DENIED_NO_PASSWORD_ERROR'].includes(code) ||
      error?.message?.startsWith('SASL: SCRAM-SERVER-FIRST-MESSAGE: client password'))
    return new BrowserError('DB_AUTH', 'Authentication failed. Check the database user and password.')
  if (['57014', '55P03', 'ETIMEDOUT', 'ER_QUERY_TIMEOUT', 'ER_LOCK_WAIT_TIMEOUT'].includes(code) ||
      error?.errcode === 5 || error?.message === 'timeout expired')
    return new BrowserError('DB_TIMEOUT', 'Database request timed out. Try a narrower filter.')
  if (['3D000', 'ER_BAD_DB_ERROR'].includes(code))
    return new BrowserError('DB_DATABASE', 'Database unavailable. Check its name.')
  if (opening || ['42501', '42P01', 'ER_TABLEACCESS_DENIED_ERROR', 'ER_NO_SUCH_TABLE'].includes(code))
    return new BrowserError('DB_SCHEMA', 'Cannot read this database or schema. Check access and reconnect.')
  return new BrowserError('DB_READ', 'Cannot read this table. Check the filter type or reconnect to refresh the schema.')
}

function invalidConnection() {
  throw new BrowserError('DB_CONFIG', 'Select a local database and check connection details.')
}

function localOptions(config) {
  const { database, user, password = '', port, host } = config
  if (!['localhost', '127.0.0.1', '::1'].includes(host) ||
      !Number.isInteger(port) || port < 1 || port > 65535 ||
      ![database, user].every(s => typeof s === 'string' && s.trim() && s.length <= 255 && !/[\0\r\n/\\]/.test(s)) ||
      typeof password !== 'string' || password.length > 4096 || password.includes('\0')) invalidConnection()
  return { database, user, password, port, host: host === 'localhost' ? '127.0.0.1' : host }
}

function sqlite(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) invalidConnection()
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(path, {
    readOnly: true, allowExtension: false, enableDoubleQuotedStringLiterals: false,
  })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=1500; PRAGMA temp_store=MEMORY')
    return {
      close: () => db.close(),
      async command(text) { db.exec(text) },
      async rows(text, args = [], data = false) {
        const stmt = db.prepare(text)
        stmt.setReadBigInts(data)
        stmt.setReturnArrays(true)
        return stmt.all(...args)
      },
    }
  } catch (error) {
    db.close()
    throw error
  }
}

async function postgres(config) {
  // Select pg's JS client explicitly; don't let NODE_PG_FORCE_NATIVE select libpq.
  const Client = require('pg/lib/client')
  const { password, ...options } = localOptions(config)
  const db = new Client({
    ...options,
    password: () => password, // Even '' must not trigger PGPASSWORD or ~/.pgpass.
    ssl: false, sslnegotiation: 'postgres', replication: 'false',
    application_name: 'Boetheos', client_encoding: 'utf8',
    options: '-c search_path=pg_catalog -c default_transaction_read_only=on -c client_encoding=UTF8',
    connectionTimeoutMillis: 4000, statement_timeout: 5000, lock_timeout: 1500,
    idle_in_transaction_session_timeout: 8000,
  })
  db.on('error', () => { /* Idle disconnect; subsequent operations report a safe error. */ })
  try {
    await db.connect()
    return {
      close: () => db.end(),
      command: text => db.query(text),
      async rows(text, values = []) {
        return (await db.query({ text, values, rowMode: 'array', queryMode: 'extended' })).rows
      },
    }
  } catch (error) {
    await db.end().catch(() => {})
    throw error
  }
}

async function mysql(config) {
  const db = await require('mysql2/promise').createConnection({
    ...localOptions(config), flags: '-LOCAL_FILES', multipleStatements: false,
    charset: 'UTF8MB4_UNICODE_CI', connectTimeout: 4000, rowsAsArray: true,
    supportBigNumbers: true, bigNumberStrings: true, dateStrings: true,
    disableEval: true, maxPreparedStatements: 64,
  })
  db.on('error', () => { /* As above, no server messages in diagnostics. */ })
  try {
    await db.query('SET SESSION TRANSACTION READ ONLY')
    return {
      close: () => db.destroy(),
      command: text => db.query(text),
      async rows(text, values = []) {
        return (await db.execute(text, values))[0]
      },
    }
  } catch (error) {
    db.destroy()
    throw error
  }
}

async function openDriver(config) {
  const engine = config?.engine
  if (!['sqlite', 'pgsql', 'mysql'].includes(engine)) invalidConnection()
  const db = engine === 'sqlite' ? sqlite(config.database)
    : engine === 'pgsql' ? await postgres(config) : await mysql(config)
  const begin = { sqlite: 'BEGIN', pgsql: 'BEGIN READ ONLY', mysql: 'START TRANSACTION READ ONLY' }[engine]
  return {
    engine, close: db.close,
    async transaction(read) {
      await db.command(begin)
      try {
        return await read(db.rows)
      } finally {
        await db.command('ROLLBACK')
      }
    },
  }
}

module.exports = { openDriver, BrowserError, safeError }
