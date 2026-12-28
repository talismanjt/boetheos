const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const { on, once } = require('node:events')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { getGitSnapshot, runGitAction } = require('../git-workflow.cjs')
const { createLiveManager } = require('../live-manager.cjs')
const { makeRunner, makeWorkspaceLifecycle } = require('../processes.cjs')

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// No HMR. Read the branch once at startup so an old process cannot masquerade
// as a replacement by reading the new checkout on each request.
function serveFixture() {
  const branch = require('node:fs').readFileSync('branch.txt', 'utf8')
  const [port, control] = process.argv.slice(2)
  let ready, frames = 0
  require('node:http').createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.url === '/api') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ branch, pid: process.pid, frames }))
    }
    if (req.url !== '/') return res.writeHead(404).end()
    const dest = req.headers['sec-fetch-dest']
    if (dest === 'iframe') frames++
    if (branch === 'B') {
      ready ??= fetch(control + '/waiting/' + (dest || 'probe'))
      await ready
    }
    res.setHeader('Content-Type', 'text/html')
    res.end(`<h1>Branch ${branch}</h1><output></output>
      <script>
        fetch('/api').then(r => r.json()).then(({ branch, pid, frames }) => {
          document.querySelector('output').textContent = 'API ' + branch
          requestAnimationFrame(() => fetch('${control}/rendered', {
            method: 'POST', mode: 'no-cors', credentials: 'omit',
            body: JSON.stringify({ pid, frames, port: location.port, text: document.body.innerText })
          }))
        })
      </script>`)
  }).listen(Number(port), '127.0.0.1')
}

async function listen(listener) {
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  return listener.address().port
}

// Use Chrome's private DevTools pipe rather than exposing a debugging port.
function browser(profile, port) {
  const child = spawn(chrome, ['--headless', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--no-first-run',
    '--disable-extensions', '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const closed = once(child, 'close')
  const pending = new Map()
  let sequence = 0, buffer = '', navigations = 0
  child.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (buffer + chunk).split('\0')
    buffer = messages.pop()
    for (const message of messages) {
      const { id, method, params, error, result } = JSON.parse(message)
      if (method === 'Network.requestWillBeSent' && params.type === 'Document' &&
        new URL(params.request.url).port === String(port)) navigations++
      if (!pending.has(id)) continue
      const { resolve, reject } = pending.get(id)
      pending.delete(id)
      if (error) reject(new Error(error.message))
      else resolve(result)
    }
  })
  child.once('close', () => {
    for (const request of pending.values()) request.reject(new Error('Chrome closed before replying.'))
  })
  function send(method, params = {}, sessionId) {
    const id = ++sequence
    const request = Promise.withResolvers()
    pending.set(id, request)
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    return request.promise
  }
  const pages = async () => (await send('Target.getTargets')).targetInfos.filter(info => info.type === 'page')
  let targetId, sessionId, loaderId, address
  return {
    async open(url) {
      assert.ok(!address, 'The switch requested a second browser tab')
      address = url
      const tabs = await pages()
      assert.equal(tabs.length, 1)
      targetId = tabs[0].targetId
      sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId
      await send('Network.enable', {}, sessionId)
      loaderId = (await send('Page.navigate', { url }, sessionId)).loaderId
      assert.ok(loaderId)
    },
    async check(count, waiting = false) {
      const tabs = await pages()
      assert.deepEqual(tabs.map(tab => tab.targetId), [targetId])
      assert.ok(tabs[0].url === address, 'Managed address changed')
      const { frameTree } = await send('Page.getFrameTree', {}, sessionId)
      assert.equal(frameTree.frame.loaderId, loaderId, 'The outer document reloaded')
      const { result } = await send('Runtime.evaluate', {
        expression: `document.elementFromPoint(innerWidth / 2, innerHeight / 2) instanceof HTMLIFrameElement`,
      }, sessionId)
      assert.equal(result.value, !waiting, 'The app should only be visible after HTTP readiness')
      assert.equal(navigations, count, 'Unexpected number of browser requests for the app document')
    },
    async close() {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      await closed
    },
  }
}

test('live tab switches A → delayed B → A once per ready run without reloading the wrapper',
  { skip: process.env.BOETHO_TEST_CHROME !== '1' || !fs.existsSync(chrome), timeout: 45_000 }, async t => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'boetheos-live-switch-'))
    const project = path.join(root, 'project')
    const control = http.createServer()
    const runner = makeRunner()
    const lifecycle = makeWorkspaceLifecycle(runner)
    let tab, manager
    t.after(async () => {
      control.close()
      control.closeAllConnections()
      await tab?.close()
      await manager?.close()
      await runner.stopAll()
      await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 6 })
    })
    await fs.promises.mkdir(project)
    const git = (...args) => execFileSync('git', args, {
      cwd: project, stdio: 'pipe', env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' },
    })
    git('init', '-b', 'A')
    git('config', 'user.name', 'Live Fixture')
    git('config', 'user.email', 'live@example.invalid')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'core.hooksPath', path.join(root, 'no-hooks'))
    await fs.promises.writeFile(path.join(project, 'serve.cjs'), `(${serveFixture.toString()})()`)
    await fs.promises.writeFile(path.join(project, 'branch.txt'), 'A')
    git('add', 'serve.cjs', 'branch.txt')
    git('commit', '-m', 'Branch A')
    git('switch', '-c', 'B')
    await fs.promises.writeFile(path.join(project, 'branch.txt'), 'B')
    git('commit', '-am', 'Branch B')
    git('switch', 'A')

    const controlUrl = `http://127.0.0.1:${await listen(control)}`
    const requests = on(control, 'request', { signal: t.signal })
    const reservation = http.createServer()
    const port = await listen(reservation)
    tab = browser(path.join(root, 'profile'), port)
    manager = createLiveManager({ getRun: runner.getRun, open: tab.open, reserved: () => false })
    const app = { id: 1, name: 'Web', command: 'node serve.cjs', port, path: project }
    await new Promise(resolve => reservation.close(resolve))
    await lifecycle.start({ id: 1, path: root }, app, () => runner.startExecutable(app, root, {
      file: process.execPath, args: ['serve.cjs', String(port), controlUrl],
    }))
    await manager.open({ id: 1, entry: '/', dependencies: [] })

    const pids = new Set()
    async function rendered(branch) {
      const { value: [req, res] } = await requests.next()
      assert.equal(req.url, '/rendered')
      let body = ''
      for await (const chunk of req) body += chunk
      res.end()
      const { pid } = runner.getRun(1)
      assert.ok(pid && !pids.has(pid), 'Expected a new managed process')
      pids.add(pid)
      const report = JSON.parse(body)
      assert.deepEqual({ ...report, text: report.text.replace(/\s+/g, ' ').trim() },
        { pid, frames: 1, port: String(port), text: `Branch ${branch} API ${branch}` })
      await tab.check(pids.size)
      assert.equal((await getGitSnapshot(root, project)).branch, branch)
    }
    async function change(branch) {
      const state = await getGitSnapshot(root, project)
      const { ref, hash } = state.branches.find(item => item.ref === `refs/heads/${branch}`)
      let affected
      await runGitAction(root, project, { action: 'switch', ref, target: hash, revision: state.revision },
        (belongs, apply) => lifecycle.switchRepository(belongs, apply, {
          beforeStop(ids) {
            affected = ids
            manager.switching(ids)
          },
        }))
      assert.deepEqual(affected, [1])
      manager.refresh(affected)
    }

    await rendered('A')
    await change('B')
    // B has bound the same port and received an HTTP probe. Hold its response
    // until Chrome confirms it hasn't attempted to navigate on TCP alone.
    const { value: [req, release] } = await requests.next()
    assert.equal(req.url, '/waiting/probe')
    await tab.check(1, true)
    release.end()
    await rendered('B')
    await change('A')
    await rendered('A')
  })
