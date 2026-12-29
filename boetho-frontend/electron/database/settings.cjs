const fs = require('node:fs/promises')
const path = require('node:path')
const { readEnvVariant } = require('../env-files.cjs')
const { inside } = require('../workspaces.cjs')

const manual = 'These settings are ambiguous. Enter the local connection manually.'
const invalidFile = 'Choose an existing, unlinked SQLite file inside this project.'
const ports = { pgsql: 5432, mysql: 3306 }
const badText = /[\x00-\x1f\x7f]/

// Deliberately support a small literal subset. Never evaluate dotenv interpolation,
// shell commands, database URLs, or template/example files to establish a target.
async function settings(root, folder, filename) {
  if (typeof filename !== 'string' || /(?:^|\.)(example|sample|template)(?:\.|$)/i.test(filename)) {
    throw new Error('Select a saved project environment file.')
  }
  const { content, revision } = await readEnvVariant(root, folder, filename)
  if (!content) throw new Error('No saved settings found. Enter a connection manually.')
  const vars = new Map()
  for (const line of content.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    if (/^\s*(?:#|$)/.test(line)) continue
    const match = line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=\s*(?:"([^"\\]*)"|'([^'\\]*)'|([^\s#'"]*))\s*(?:#.*)?$/)
    if (!match) throw new Error(manual)
    const [, key, double, single, plain] = match
    if (!/^DB_|^DATABASE_URL$/.test(key)) continue
    const value = double ?? single ?? plain
    if (vars.has(key) || value.includes('$') || badText.test(value)) throw new Error(manual)
    vars.set(key, value)
  }
  return connectionSettings(vars, filename, revision)
}

function connectionSettings(vars, filename, revision) {
  if (vars.get('DB_URL') || vars.get('DATABASE_URL') || vars.get('DB_SOCKET')) throw new Error(manual)
  const engine = vars.get('DB_CONNECTION')
  const database = vars.get('DB_DATABASE')
  if (!['sqlite', 'pgsql', 'mysql'].includes(engine) || !database || database.includes('://')) throw new Error(manual)
  const config = { engine, database, filename, revision }
  if (engine === 'sqlite') return config
  return network({ ...config, host: vars.get('DB_HOST'), port: Number(vars.get('DB_PORT') ?? ports[engine]),
    user: vars.get('DB_USERNAME'), password: vars.get('DB_PASSWORD') ?? '' })
}

function network(input) {
  const { engine, database, user, port = ports[engine], password = '' } = input
  const host = input.host === 'localhost' ? '127.0.0.1' : input.host
  if (!['pgsql', 'mysql'].includes(engine) || !['127.0.0.1', '::1'].includes(host)) {
    throw new Error('Use a local server at 127.0.0.1, ::1 or localhost.')
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
    [database, user].some(v => typeof v !== 'string' || !v.trim() || v.length > 256 || badText.test(v) || v.includes('://')) ||
    typeof password !== 'string' || password.length > 4096 || password.includes('\0')) throw new Error(manual)
  return { engine, database, host, port, user, password, filename: input.filename, revision: input.revision }
}

async function preview(root, folder, serviceId, filename) {
  const { password, ...safe } = await settings(root, folder, filename)
  return { ...safe, serviceId }
}

async function sqliteFile(folder, name, excluded) {
  if (typeof name !== 'string' || !name || badText.test(name) || name.includes('?') ||
      name.split(/[\\/]/).includes('..') || /^(file:|:memory:)/i.test(name)) throw new Error(invalidFile)
  const file = path.resolve(folder, name)
  const parent = path.dirname(file)
  if (await inside(folder, parent) !== parent || file === excluded) throw new Error(invalidFile)
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const location = file + suffix
    const info = await fs.lstat(location).catch(error => {
      if (suffix && error.code === 'ENOENT') return null
      throw new Error(invalidFile)
    })
    if (info && (!info.isFile() || info.nlink !== 1 || await fs.realpath(location) !== location)) throw new Error(invalidFile)
  }
  return file
}

async function resolveConnection(root, folder, input, excluded) {
  if (input.engine === 'sqlite') return { engine: 'sqlite', database: await sqliteFile(folder, input.database, excluded) }
  const target = network(input)
  if (input.filename && !target.password) {
    const stored = await settings(root, folder, input.filename)
    if (!['revision', 'engine', 'host', 'port', 'user', 'database'].every(k => target[k] === stored[k])) {
      throw new Error('Settings changed. Review them again or use a manual connection.')
    }
    target.password = stored.password
  }
  return target
}

module.exports = { preview, resolveConnection, sqliteFile, connectionSettings }
