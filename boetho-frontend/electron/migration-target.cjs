const { createHash } = require('node:crypto')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')
const { inside, validPort } = require('./workspaces.cjs')
const { detectProjectFramework, readMigrationInputs } = require('./env-files.cjs')
const { connectionSettings, sqliteFile } = require('./database/settings.cjs')

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const review = 'Review the Laravel service, ignored local .env, uncached configuration and database before migrating.'
const stages = new Set(['APP_ENV', 'APP_STAGE', 'NODE_ENV', 'ENVIRONMENT'])
const databaseKeys = new Set(['DB_CONNECTION', 'DB_DATABASE', 'DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD',
  'DB_FOREIGN_KEYS', 'DB_CHARSET', 'DB_COLLATION', 'DB_SSLMODE'])
const overrides = /^(?:DATABASE_|BOETHEOS_LOCAL_DB$|APP_(?:\w+_(?:PATH|CACHE)|ENV_FILE)$|LARAVEL_|PG[A-Z_]|MYSQL_|MARIADB_|PHPRC$|PHP_INI_SCAN_DIR$)/i

function inheritedOverride(name) {
  // PHP may expose dotted or space-separated names with underscores.
  const key = name.replace(/[ .]/g, '_')
  return /^(?:DB_|APP_|ENVIRONMENT$)/i.test(key) || overrides.test(key)
}

function migrationCommand(app) {
  return validPort(app.port) && app.command === `php artisan serve --host=127.0.0.1 --port=${app.port}`
}

async function eligible(root, app) {
  try {
    if (!migrationCommand(app)) return null
    if (await detectProjectFramework(root, app.path) !== 'laravel') return null
    return await inside(root, app.path)
  } catch {
    return null
  }
}

function localConnection(vars) {
  if (!vars.has('APP_ENV')) throw new Error(review)
  for (const [key, value] of vars) {
    if (overrides.test(key)) throw new Error(review)
    if (stages.has(key.toUpperCase()) && (!stages.has(key) || !['local', 'development'].includes(value))) {
      throw new Error(review)
    }
    if (!/^DB_/i.test(key)) continue
    // Laravel's env() coerces reserved words even after dotenv unquotes
    // them. Do not let a coerced path or identifier select a fallback.
    if (!databaseKeys.has(key) || /[$\\\x00-\x1f\x7f]/.test(value)) throw new Error(review)
    if (key === 'DB_FOREIGN_KEYS') {
      if (!/^(?:true|false|0|1)$/i.test(value)) throw new Error(review)
      continue
    }
    if (/^(?:true|false|null|empty|\((?:true|false|null|empty)\))$/i.test(value)) throw new Error(review)
    // Some connector options become part of PDO's semicolon-delimited DSN.
    if (['DB_CHARSET', 'DB_COLLATION', 'DB_SSLMODE'].includes(key) && !/^[\w-]+$/.test(value)) throw new Error(review)
  }
  if (vars.has('DB_PORT') && !/^[1-9]\d{0,4}$/.test(vars.get('DB_PORT'))) throw new Error(review)
  const connection = connectionSettings(vars)
  if (connection.engine === 'sqlite') {
    if (['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD'].some(key => vars.has(key))) throw new Error(review)
  } else {
    // Check the literal before relying on the read-only adapter's normalized
    // host. PHP might use name resolution or a Unix socket for localhost.
    if (!['127.0.0.1', '::1'].includes(vars.get('DB_HOST'))) throw new Error(review)
    if (!/^[A-Za-z0-9_-]{1,63}$/.test(connection.database) ||
        /^(?:information_schema|mysql|performance_schema|sys|postgres|template[01])$/i.test(connection.database)) {
      throw new Error(review)
    }
  }
  return connection
}

async function sqliteTarget(cwd, database, catalog) {
  if (!path.isAbsolute(catalog) || database !== database.trim() || /['":#\p{Cf}]/u.test(database) ||
      database === '0' || /(?:^|\/)\.$|\/$/.test(database)) throw new Error(review)
  const file = await sqliteFile(cwd, database, catalog)
  const excluded = await fs.realpath(catalog).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return path.resolve(catalog)
  })
  if (['', '-wal', '-shm', '-journal'].some(suffix => file === excluded + suffix || file + suffix === excluded)) {
    throw new Error(review)
  }
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const info = await handle.stat({ bigint: true })
    if (!info.isFile() || info.nlink !== 1n) throw new Error(review)
    // Laravel also supports a freshly created zero-length database. Never
    // open a connection or create a file merely to validate it.
    if (info.size > 0n) {
      const header = Buffer.alloc(16)
      const { bytesRead } = await handle.read(header, 0, header.length, 0)
      if (bytesRead !== header.length || !header.equals(Buffer.from('SQLite format 3\0'))) throw new Error(review)
    }
    const current = await fs.lstat(file, { bigint: true })
    if (current.dev !== info.dev || current.ino !== info.ino || current.nlink !== 1n ||
        await fs.realpath(file) !== file) throw new Error(review)
    // Normal migrations change file size and timestamps, not file identity.
    return { key: digest(['sqlite', file]), identity: [info.dev, info.ino, info.birthtimeNs].map(String),
      network: false, label: `SQLite · ${path.relative(cwd, file)}` }
  } finally {
    await handle.close()
  }
}

function networkTarget({ engine, host, port, database }) {
  // Conservatively share a lock across loopback aliases, users and MySQL
  // installations with case-insensitive names. Never include credentials.
  const key = digest([engine, 'loopback', port, engine === 'mysql' ? database.toLowerCase() : database])
  const server = host === '::1' ? '[::1]' : host
  return { key, identity: [engine, host, port, database], network: true,
    label: `${engine === 'mysql' ? 'MySQL' : 'PostgreSQL'} · ${server}:${port} / ${database}` }
}

async function inspectTarget(root, app, catalog, env = process.env) {
  try {
    const cwd = await eligible(root, app)
    if (!cwd || Object.keys(env).some(inheritedOverride)) throw new Error(review)
    const inputs = await readMigrationInputs(root, cwd)
    const connection = localConnection(inputs.vars)
    const { key, identity, network, label } = connection.engine === 'sqlite'
      ? await sqliteTarget(cwd, connection.database, catalog) : networkTarget(connection)
    const revision = digest([cwd, key, identity, inputs.revision, inputs.configuration])
    return { cwd, key, revision, network, label }
  } catch {
    // Neither filesystem paths, Git stderr nor dotenv literals may escape.
    throw new Error(review)
  }
}

module.exports = { migrationCommand, eligible, inspectTarget }
