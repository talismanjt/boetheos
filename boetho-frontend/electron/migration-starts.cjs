const { inside } = require('./workspaces.cjs')
const { migrationCommand } = require('./migration-target.cjs')
const { runMigration } = require('./migration-runner.cjs')

const worker = app => /^php artisan (?:queue:(?:work|listen) --no-interaction|reverb:start --host=127\.0\.0\.1 --port=\d+)$/.test(app.command)
const review = 'Review the database and reapprove Laravel migrations in Workspace settings.'
const paused = 'Start the Laravel backend successfully before starting this service.'

// Launch groups live for one Start All / setup / switch action. In-flight
// reservations also cover overlapping requests and duplicate workspace aliases.
function createMigrationStarts({ settings, processes, current, execute = runMigration }) {
  const projects = new Map()
  const databases = new Set()
  const retry = new Map()
  const workers = new Map()
  const failed = new Map()

  function hasWorker(cwd) {
    for (const [id, { folder, generation }] of workers) {
      if (!processes.isActive(id) || processes.getRun(id)?.generation !== generation) workers.delete(id)
      else if (folder === cwd) return true
    }
    return false
  }

  async function migrate(entry, row, verify, batch, launch) {
    const { cwd, env, signal, recheck, progress } = launch
    async function validate() {
      if (verify) await verify().catch(() => {
        throw new Error('The Git checkout changed. Review it, then turn the Git migration setting off and on again.')
      })
      await recheck().catch(() => { throw new Error('The project or port changed. Review the service before retrying.') })
      const target = await settings.target(entry, env).catch(() => null)
      if (!target || target.cwd !== cwd || target.approval !== row.approval) throw new Error(review)
      if (!current(entry) || settings.get(entry) !== row || signal.aborted) throw new Error(review)
      return target
    }
    const target = await validate()
    if (hasWorker(cwd)) throw new Error('Stop this project’s queue workers and Reverb before running migrations.')
    let job = batch.get(cwd) ?? projects.get(cwd)
    if (job && (job.key !== target.key || job.revision !== target.revision)) throw new Error(review)
    if (!job) {
      if (databases.has(target.key)) throw new Error('Another project is migrating this database. Wait and retry.')
      databases.add(target.key)
      job = { key: target.key, revision: target.revision }
      projects.set(cwd, job)
      job.done = Promise.resolve().then(() => {
        signal.throwIfAborted()
        return execute({ cwd, env, signal })
      }).catch(error => {
        if (error.code === 'MIGRATION_CLEANUP') job.uncertain = true
        throw error
      }).finally(() => {
        if (job.uncertain) return
        projects.delete(cwd)
        databases.delete(target.key)
      })
    }
    batch.set(cwd, job)
    progress('Running migrations…')
    await job.done
    await validate()
    progress('Migrations completed. Starting the service…')
  }

  async function startGroup(entries, cause = 'start', verifyTarget, skipped = []) {
    // A damaged preference file cannot authorize writes or silently bypass
    // a server's opt-in. Other projects can still start independently.
    let settingsError
    if ([...entries, ...skipped].some(({ app }) => migrationCommand(app))) {
      try { await settings.ready() } catch (error) { settingsError = error }
    }
    const batch = new Map()
    const plans = await Promise.all(entries.map(async entry => {
      const { app, root } = entry
      const cwd = await inside(root, app.path).catch(() => app.path)
      const blocked = settingsError && migrationCommand(app)
      const row = !blocked && settings.get(entry)
      const previous = retry.get(app.id)
      const verify = cause === 'git' ? verifyTarget : previous?.verify
      const required = blocked || (cause !== 'recovery' && (row?.[cause] || (previous && row?.git)))
      return { entry, cwd, row, verify, required, blocked }
    }))
    for (const entry of skipped) {
      if (cause === 'git' && (settingsError ? migrationCommand(entry.app) : settings.get(entry)?.git)) {
        failed.set(entry.app.id, entry.cwd)
      }
    }
    const jobs = new Map()
    async function start(plan) {
      const { entry, cwd, row, verify, required, blocked } = plan
      const { app } = entry
      if (blocked) {
        failed.set(app.id, cwd)
        throw settingsError
      }
      if (!current(entry) || settings.get(entry) !== row) throw new Error('Review the saved service before starting.')
      let beforeSpawn
      if (required) {
        if (verify) retry.set(app.id, { verify })
        failed.set(app.id, cwd)
        beforeSpawn = launch => migrate(entry, row, verify, batch, launch)
      } else if (worker(app)) {
        beforeSpawn = async launch => {
          if (launch.cwd !== cwd) throw new Error(paused)
          const dependencies = plans.filter(other => other.cwd === cwd && other.required)
          if (dependencies.length) {
            launch.progress('Waiting for Laravel migrations…')
            const waiting = Promise.allSettled(dependencies.map(other => jobs.get(other)))
            const results = await Promise.race([waiting, new Promise((_, reject) => {
              launch.signal.addEventListener('abort', () => reject(new Error(paused)), { once: true })
            })])
            if (results.some((result, index) => result.status === 'rejected' ||
                !processes.isActive(dependencies[index].entry.app.id))) throw new Error(paused)
            await launch.recheck().catch(() => { throw new Error(paused) })
          }
          if (projects.has(cwd) || [...failed.values()].includes(cwd) || !current(entry) || launch.signal.aborted) throw new Error(paused)
          workers.set(app.id, { folder: cwd, generation: processes.getRun(app.id).generation })
        }
      }
      // Preserve the reviewed-port preference for legacy portless aliases.
      if (cause === 'start' && app.port === null && !worker(app)) {
        await Promise.allSettled(plans.filter(other => other.cwd === cwd && other.entry.app.port != null)
          .map(other => jobs.get(other)))
      }
      await entry.launch(beforeSpawn)
      if (processes.isActive(app.id)) forget(app.id)
    }
    for (const plan of plans) jobs.set(plan, Promise.resolve().then(() => start(plan)))
    return Promise.allSettled(jobs.values())
  }

  function forget(id) {
    retry.delete(id)
    failed.delete(id)
  }
  return { startGroup, forget, busy: () => projects.size > 0 }
}

module.exports = { createMigrationStarts }
