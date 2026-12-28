const http = require('node:http')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { setTimeout: delay } = require('node:timers/promises')
const { findProcessOnPort, probe, validatePort } = require('./processes.cjs')
const { createLivePage } = require('./live-page.cjs')

const exec = promisify(execFile)

function localPath(value) {
  // Deliberately omit credentials, query strings and ambiguous URL encodings.
  if (typeof value !== 'string' || value.length > 512 || !/^\/(?!\/)[\w./~-]*$/.test(value) ||
      new URL(value, 'http://127.0.0.1').pathname !== value) {
    throw new Error('Use a local path such as / or /login, without a query string.')
  }
  return value
}

async function ownsListener({ port, pid }) {
  if (!Number.isSafeInteger(pid) || pid < 2) return false
  const listeners = await findProcessOnPort(port)
  if (!listeners.length) return false
  if (listeners.every(owner => owner === pid)) return true
  try {
    if (process.platform !== 'win32') {
      // Managed launches use a dedicated process group. npm and Laravel can
      // listen in a grandchild rather than the launcher itself.
      const { stdout } = await exec('/bin/ps', ['-o', 'pgid=', '-p', listeners.join(',')], { timeout: 2500 })
      const groups = stdout.trim().split(/\s+/).map(Number)
      return groups.length === listeners.length && groups.every(group => group === pid)
    }
    const { stdout } = await exec(require('node:path').join(process.env.SystemRoot || 'C:\\Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId | Select-Object ProcessId,ParentProcessId | ConvertTo-Json -Compress'],
    { windowsHide: true, timeout: 4000 })
    const parents = new Map(JSON.parse(stdout).map(row => [row.ProcessId, row.ParentProcessId]))
    return listeners.every(owner => {
      for (let depth = 0; depth < 32 && owner; depth++) {
        if (owner === pid) return true
        owner = parents.get(owner)
      }
      return false
    })
  } catch {
    return false
  }
}

async function originFor(port) {
  validatePort(port)
  if (await probe(port, '127.0.0.1')) return `http://127.0.0.1:${port}`
  if (await probe(port, '::1')) return `http://[::1]:${port}`
  return null
}

// No cookies, response bodies, redirect targets or headers cross the bridge.
async function checkHttp(origin, entry, signal) {
  let url = new URL(localPath(entry), origin)
  for (let step = 0; step <= 3; step++) {
    const { statusCode, headers } = await new Promise((resolve, reject) => {
      http.get(url, { agent: false, signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) }, response => {
        resolve(response)
        response.destroy()
      }).on('error', reject)
    })
    if ([301, 302, 303, 307, 308].includes(statusCode) && headers.location) {
      url = new URL(headers.location, url)
      if (url.origin !== origin || url.username || url.password) return 'redirect'
      continue
    }
    if (statusCode < 200 || statusCode >= 300) return 'waiting'
    const ancestors = /(?:^|[;,])\s*frame-ancestors\s+([^;,]+)/i.exec(headers['content-security-policy'] ?? '')
    if (ancestors ? !ancestors[1].split(/\s+/).includes('*') : /deny|sameorigin/i.test(headers['x-frame-options'] ?? '')) {
      return 'blocked'
    }
    return 'ready'
  }
  return 'redirect'
}

function createLiveManager({ getRun, open, reserved, owns = ownsListener, timeout = 45000 }) {
  const pages = new Map()
  const pending = new Map()
  const affected = (item, ids) => item.ids.some(id => ids.includes(id))
  const matches = ids => [...pages.values()].filter(item => affected(item, ids))
  const current = item => item.ids.every((id, i) => {
    const run = getRun(id)
    return run && run.generation === item.runs[i]?.generation && ['starting', 'running'].includes(run.status)
  })

  function show(item, state, message) {
    item.state = state
    item.message = message
    item.page.update({ state, message, generation: item.generation })
  }

  function invalidate(item) {
    item.abort?.abort()
    clearTimeout(item.monitor)
    item.generation++
  }

  function monitor(item, signal) {
    // A launcher can outlive the child that owned the listening socket.
    item.monitor = setTimeout(async () => {
      const verified = current(item) && (await Promise.all(item.runs.map(owns)).catch(() => [])).filter(Boolean).length === item.ids.length
      if (signal.aborted) return
      if (!verified || !current(item)) {
        invalidate(item)
        show(item, 'failed', 'Service or listener changed. Review the site and retry in Services.')
      } else monitor(item, signal)
    }, 3000)
    item.monitor.unref()
  }

  async function wait(item, signal) {
    const end = Date.now() + timeout
    let issue = 'The site did not respond. Check the entry path and service logs.'
    while (Date.now() < end && !signal.aborted) {
      if (!current(item)) return show(item, 'failed', 'A service stopped. Review Services and retry.')
      const results = await Promise.all(item.runs.map(async (run, index) => {
        if (getRun(item.ids[index])?.status !== 'running') return 'waiting'
        const origin = index ? await originFor(run.port) : item.origin
        if (!origin || !await owns(run) || signal.aborted) return 'unknown'
        const result = await checkHttp(origin, index ? item.health[item.ids[index]] ?? '/' : item.entry, signal)
          .catch(() => 'waiting')
        if (result === 'ready' && !await owns(run)) return 'unknown'
        return result === 'blocked' && index ? 'ready' : result
      }))
      if (signal.aborted) return
      if (results.includes('redirect')) return show(item, 'failed', 'The site redirected away from its local address. Review the entry path.')
      if (results[0] === 'blocked') return show(item, 'blocked', 'This site restricts embedding. Open it directly and refresh manually.')
      if (results.every(result => result === 'ready') && current(item)) {
        show(item, 'ready', 'Loading page…')
        monitor(item, signal)
        return
      }
      const index = results.findIndex(result => result !== 'ready')
      if (index >= 0) {
        const label = `Port ${item.runs[index].port}`
        issue = results[index] === 'unknown' ? `${label}: listener ownership could not be verified.`
          : `${label}: check the HTTP path and service logs.`
      }
      await delay(750, undefined, { signal })
    }
    if (!signal.aborted) show(item, 'failed', `${issue} Retry from Services.`)
  }

  function refresh(ids, onlySite = false) {
    for (const item of matches(ids)) {
      if (onlySite && !ids.includes(item.ids[0])) continue
      invalidate(item)
      item.runs = item.ids.map(getRun)
      if (!current(item) || item.runs.some((run, index) => run.port !== item.ports[index])) {
        show(item, 'failed', 'Review the affected services and ports in Boetheos.')
        continue
      }
      show(item, 'waiting', 'Waiting for services…')
      item.abort = new AbortController()
      const { signal } = item.abort
      void wait(item, signal).catch(() => {
        if (!signal.aborted) show(item, 'failed', 'Could not verify the local site. Check Services.')
      })
    }
  }

  function switching(ids) {
    for (const item of pending.values()) if (affected(item, ids)) item.cancelled = true
    for (const item of matches(ids)) {
      invalidate(item)
      show(item, 'switching', 'Switching branches…')
    }
  }

  function remove(ids) {
    for (const item of pending.values()) if (affected(item, ids)) item.cancelled = true
    for (const item of matches(ids)) {
      invalidate(item)
      pages.delete(item.ids[0])
      item.page.close()
    }
  }

  async function openPage({ id, entry, dependencies, health = {} }) {
    localPath(entry)
    const ids = [id, ...dependencies]
    for (const dep of dependencies) localPath(health[dep] ?? '/')
    if (pending.has(id)) throw new Error('This live page is already opening.')
    const item = { ids, entry, health, generation: 0, runs: ids.map(getRun) }
    if (!current(item) || item.runs.some(run => !run.port)) throw new Error('Start the site and its selected dependencies first.')
    item.ports = item.runs.map(run => run.port)
    pending.set(id, item)
    try {
      const deadline = Date.now() + timeout
      while (!item.cancelled && current(item) && Date.now() < deadline) {
        item.origin = await originFor(item.ports[0])
        if (item.origin && await owns(item.runs[0])) break
        item.origin = null
        await delay(400)
      }
      if (!item.origin || item.cancelled || !current(item)) throw new Error('Could not verify the managed site. Check its port and logs, then retry.')
      item.page = await createLivePage({ origin: item.origin, entry, reserved })
      if (item.cancelled || !current(item)) {
        item.page.close()
        throw new Error('The service changed. Review the current run.')
      }
      const prior = pages.get(id)
      if (prior) {
        invalidate(prior)
        prior.page.close()
      }
      pages.set(id, item)
      refresh([id], true)
      try {
        await open(item.page.url)
      } catch {
        if (pages.get(id) === item) remove([id])
        throw new Error('The browser could not open the live page.')
      }
    } finally {
      pending.delete(id)
    }
  }

  return {
    open: openPage, switching, refresh, remove,
    issue(id) {
      const item = pages.get(id)
      return item && ['failed', 'blocked'].includes(item.state) ? item.message : undefined
    },
    waiting: id => pages.get(id)?.state === 'waiting',
    pageIds: ids => matches(ids).map(item => item.ids[0]),
    reserved: port => [...pages.values()].some(item => item.page.port === port),
    close: () => remove([...pages.keys(), ...pending.keys()]),
  }
}

module.exports = { createLiveManager, checkHttp, ownsListener, localPath }
