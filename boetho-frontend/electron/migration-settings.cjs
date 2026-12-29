const fs = require('node:fs/promises')
const { createHash, randomUUID } = require('node:crypto')
const { migrationCommand, eligible, inspectTarget } = require('./migration-target.cjs')

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const identity = ({ root, workspaceId, app }) =>
  digest([root, workspaceId, app.id, app.path, app.command, app.port])
const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

// Only the main process writes this file. The renderer never supplies paths,
// commands, database details, or the approval fingerprint.
function createMigrationSettings(file, catalog, confirm, inspect = inspectTarget) {
  let rows
  let loading
  async function load() {
    try {
      const contents = await fs.readFile(file, 'utf8')
      const saved = JSON.parse(contents)
      if (!Array.isArray(saved)) throw new Error()
      const result = new Map()
      for (const row of saved) {
        if (!Number.isSafeInteger(row.id) || row.id <= 0 || result.has(row.id) ||
            typeof row.start !== 'boolean' || typeof row.git !== 'boolean' ||
            !validHash(row.identity) || !validHash(row.approval)) throw new Error()
        result.set(row.id, row)
      }
      rows = result
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('Could not read Laravel migration settings. Review the desktop profile.')
      rows = new Map()
    }
  }
  function ready() {
    return loading ??= load().catch(error => {
      loading = undefined
      throw error
    })
  }
  async function write(next) {
    const temp = `${file}.${randomUUID()}`
    try {
      await fs.writeFile(temp, JSON.stringify([...next.values()]), { flag: 'wx', mode: 0o600 })
      await fs.rename(temp, file)
      rows = next
    } catch {
      await fs.unlink(temp).catch(() => {})
      throw new Error('Could not save Laravel migration settings. Try again.')
    }
  }
  async function forget(ids) {
    await ready()
    const next = new Map(rows)
    for (const id of ids) next.delete(id)
    if (next.size !== rows.size) await write(next)
  }
  function get(entry) {
    if (!migrationCommand(entry.app)) return
    const row = rows.get(entry.app.id)
    return row?.identity === identity(entry) ? row : undefined
  }
  async function target(entry, env) {
    const current = await inspect(entry.root, entry.app, catalog, env)
    const approval = digest([identity(entry), current.cwd, current.key, current.revision])
    return { ...current, approval }
  }
  async function list(entries) {
    await ready()
    const result = []
    for (const entry of entries) {
      const { app, root } = entry
      const row = get(entry)
      if (!row && !await eligible(root, app)) continue
      const review = row && (await target(entry).catch(() => null))?.approval !== row.approval
      result.push({ id: app.id, start: !!row?.start, git: !!row?.git, review: !!review })
    }
    return result
  }
  async function set(entry, start, git) {
    if (typeof start !== 'boolean' || typeof git !== 'boolean') throw new Error('Choose a migration setting.')
    await ready()
    const id = entry.app.id
    if (!start && !git) {
      await forget([id])
    } else {
      const reviewed = await target(entry)
      if (!confirm(entry.app, reviewed, { start, git })) throw new Error('Migration settings were left unchanged.')
      if ((await target(entry)).approval !== reviewed.approval) throw new Error('Database settings changed. Review them again.')
      const row = { id, start, git, identity: identity(entry), approval: reviewed.approval }
      await write(new Map(rows).set(id, row))
    }
    return { id, start, git }
  }
  async function preview(entries) {
    if (entries.some(({ app }) => migrationCommand(app))) await ready()
    const enabled = entries.filter(entry => get(entry)?.git)
    return {
      migrations: enabled.map(({ app }) => ({ id: app.id, name: app.name })),
      migrationRevision: digest(enabled.map(get)),
    }
  }
  return { ready, list, set, get, target, forget, preview }
}

module.exports = { createMigrationSettings }
