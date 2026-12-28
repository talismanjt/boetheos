const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')

// Exercise real React + xterm in a disposable browser profile. No Electron
// bridge, real shell, tmux server, clipboard access or workspace is involved.
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const dockFixture = String.raw`
import { createRoot } from 'react-dom/client'
import { StrictMode, useState } from 'react'
import { TerminalDock } from './src/components/terminal-dock'
import './src/index.css'

let listener, update, created = 0
const inputs = [], acks = [], sizes = [], errors = []
const desktop = {
  ptyPlatform: 'darwin',
  ptyCreate: async () => {
    const id = 'x' + (++created)
    listener({ id, data: 'hello world' })
    return id
  },
  onPty: fn => { listener = fn; return () => { listener = null } },
  ptyAck: async (...args) => acks.push(args),
  ptyInput: async (...args) => inputs.push(args),
  ptyResize: async (...args) => sizes.push(args),
  ptyClose: async (root, id) => listener({ id, exit: 129 }),
}
const workspace = { name: 'Demo', path: '/fixture', applications: [] }
function App() {
  const [props, set] = useState({ visible: true, workspace })
  const [counts, onCounts] = useState({})
  update = set
  return <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
    <main className="app-shell" style={{ flex: 1, minHeight: 0 }}>{JSON.stringify(counts)}</main>
    <TerminalDock desktop={desktop} {...props} onCounts={onCounts}
      onHide={() => set(previous => ({ ...previous, visible: false }))} />
  </div>
}
const $ = selector => document.querySelector(selector)
const click = selector => $(selector).click()
const check = (condition, label) => { if (!condition) throw Error(label) }
async function until(predicate, label) {
  const deadline = performance.now() + 3000
  while (!predicate()) {
    check(performance.now() < deadline, label)
    await new Promise(requestAnimationFrame)
  }
}
window.addEventListener('error', event => errors.push(event.message))
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
window.confirm = () => true
createRoot($('#root')).render(<StrictMode><App /></StrictMode>)
async function run() {
  await until(() => $('.terminal-empty'), 'initial controls')
  check(created === 0, 'unrequested session')
  const launch = { root: workspace.path, request: {}, nonce: 1 }
  update({ visible: true, workspace, launch })
  await until(() => acks.length && sizes.length && $('textarea'), 'early data or resize')
  await until(() => document.activeElement === $('textarea'), 'terminal focus')
  $('textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', bubbles: true, cancelable: true }))
  check(document.activeElement === $('.terminal-tabs button'), 'escape to controls')
  click('.terminal-tabs button')
  const clip = new DataTransfer()
  clip.setData('text/plain', 'hi\n')
  $('textarea').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip }))
  await until(() => $('.terminal-review'), 'paste review')
  check(inputs.length === 0, 'unreviewed paste')
  click('.modal-actions button')
  await until(() => !$('.terminal-review'), 'dismiss paste')
  update({ visible: true, workspace: { ...workspace, path: '/other' }, launch })
  await until(() => $('textarea').readOnly, 'inactive input')
  update({ visible: true, workspace, launch: { ...launch } })
  await until(() => !$('textarea').readOnly, 'resume input')
  click('[aria-label="Search terminal"]')
  await until(() => $('.terminal-search input'), 'search')
  click('[aria-label="Close search"]')
  click('[aria-label="Maximize terminal"]')
  await until(() => $('.terminal-dock').clientHeight === window.innerHeight, 'maximize')
  click('[aria-label="Restore terminal"]')
  await until(() => $('.terminal-dock').clientHeight < window.innerHeight, 'restore')
  click('.terminal-status button:last-child')
  await until(() => $('.terminal-empty') && $('main').textContent === '{}', 'close')
  check(created === 1, 'duplicate launch')
  check(acks.length === 1 && acks[0][1] === 11, 'incorrect credit')
}
run().catch(error => errors.push(String(error))).finally(() => fetch('/result', {
  method: 'POST', body: JSON.stringify(errors),
}))
`

const navigationFixture = String.raw`
import { createRoot } from 'react-dom/client'
import { WorkspaceScreen } from './src/components/workspace'
import './src/index.css'
const errors = []
const desktop = {
  selectWorkbench: async () => {},
  request: async () => ({ workspaces: [{ id: 1, name: 'Demo', path: '/demo', applications: [] }] }),
  getStatus: async () => ({}),
  getTerminalSettings: async () => ({ available: false }),
}
const $ = selector => document.querySelector(selector)
const check = (value, message) => { if (!value) throw Error(message) }
const frame = () => new Promise(requestAnimationFrame)
const app = createRoot($('#root'))
async function run() {
  for (const [index, expected] of ['sidebar', 'island'].entries()) {
    app.render(<WorkspaceScreen key={index} desktop={desktop} theme="dark" />)
    while (!$('.home-health')) await frame()
    check($('.workbench').dataset.navigation === expected, 'navigation on mount')
    check(document.querySelectorAll('.module-nav button').length === 9, 'all destinations')
    const first = $('[data-module="home"]').getBoundingClientRect()
    const next = $('[data-module="overview"]').getBoundingClientRect()
    check(expected === 'sidebar' ? next.top > first.top : next.left > first.left, 'layout orientation')
    $('[data-module="settings"]').click()
    await frame()
    check(document.activeElement === $('main h1'), 'settings focus')
    check($('input[name=navigation]:checked').value === expected, 'selected layout')
    if (!index) {
      $('input[value="island"]').click()
      await frame()
      check($('.workbench').dataset.navigation === 'island', 'live appearance')
      check($('[data-module="settings"]').ariaCurrent === 'page', 'retain page')
    }
  }
  $('[data-module="applications"]').click()
  await frame()
  check($('main h1').textContent === 'Services', 'direct navigation')
}
run().catch(error => errors.push(String(error))).finally(() => fetch('/result', {
  method: 'POST', body: JSON.stringify(errors),
}))
`

const options = { skip: process.env.BOETHO_TEST_CHROME !== '1' || !fs.existsSync(chrome), timeout: 30000 }
test('terminal dock: narrow layout, early output, focus, paste review, workspace isolation and close',
  options, t => renderFixture(t, dockFixture))
test('workbench navigation: sidebar default, island orientation, live updates, focus and persistence',
  options, t => renderFixture(t, navigationFixture))

async function renderFixture(t, fixture) {
  const { build } = await import('vite')
  const root = path.resolve(__dirname, '../..')
  const entry = path.join(root, 'pty-fixture.jsx')
  const { output } = await build({
    root, configFile: false, logLevel: 'error',
    plugins: [
      (await import('@vitejs/plugin-react')).default(),
      (await import('@tailwindcss/vite')).default(),
      {
        name: 'pty-fixture',
        resolveId(id) { if (id === 'fixture') return entry },
        load(id) { if (id === entry) return fixture },
      },
    ],
    build: { write: false, rolldownOptions: { input: 'fixture' } },
  })
  const html = `<div id="root"></div>${output.filter(file => file.fileName.endsWith('.css'))
    .map(file => `<link rel="stylesheet" href="/${file.fileName}">`).join('')}
    <script type="module" src="/${output.find(file => file.isEntry).fileName}"></script>`
  const { promise, resolve } = Promise.withResolvers()
  const server = http.createServer((req, res) => {
    if (req.url === '/result' && req.method === 'POST') {
      let text = ''
      req.on('data', data => { text += data }).on('end', () => { res.end(); resolve(text) })
      return
    }
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html')
      return res.end(html)
    }
    const file = output.find(item => '/' + item.fileName === req.url)
    res.setHeader('content-type', req.url.endsWith('.css') ? 'text/css' : req.url.endsWith('.js') ? 'application/javascript' : 'font/woff2')
    res.end(file?.code ?? file?.source)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boetho-pty-ui-'))
  const proc = spawn(chrome, ['--headless', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--no-first-run', '--disable-extensions',
    '--window-size=640,540', `--user-data-dir=${dir}`, `http://127.0.0.1:${server.address().port}`], { stdio: 'ignore' })
  t.after(async () => {
    server.close()
    if (proc.exitCode === null && proc.kill()) await new Promise(resolve => proc.once('exit', resolve))
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 6 })
  })
  assert.deepEqual(JSON.parse(await promise), [])
}
