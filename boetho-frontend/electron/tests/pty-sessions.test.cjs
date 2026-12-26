const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const native = require('node-pty')
const { createPtySessions } = require('../pty-sessions.cjs')

const root = path.resolve('fixture')
const folder = path.join(root, 'api')

function fixture(t) {
  const children = []
  const events = []
  t.mock.method(native, 'spawn', (file, args, options) => {
    const child = {
      file, args, options, writes: [],
      onData(fn) { this.output = fn },
      onExit(fn) { this.exit = fn },
      write(data) { this.writes.push(data) },
      resize(cols, rows) { this.size = [cols, rows] },
      pause() { this.paused = true },
      resume() { this.paused = false },
      destroy() { this.closed = true },
      kill() { this.closed = true },
    }
    children.push(child)
    return child
  })
  return { sessions: createPtySessions(event => events.push(event)), children, events }
}

test('commands are typed for review into a fresh login shell, never executed or logged', t => {
  const { sessions, children, events } = fixture(t)
  const original = process.env
  process.env = { ...original, BOETHEOS_DESKTOP_KEY: 'fixture', BOETHO_TOKEN: 'fixture',
    ELECTRON_RUN_AS_NODE: '1', TMUX: 'fixture', TMUX_PANE: 'fixture' }
  t.after(() => { process.env = original })
  const command = 'php artisan test --filter=OrderTest'
  sessions.create(root, folder, { serviceId: 1, command })
  const child = children[0]
  assert.equal(child.options.cwd, folder)
  assert.equal(child.options.name, 'xterm-256color')
  assert.ok(!Object.keys(child.options.env).some(key => /^(BOETH|ELECTRON_|TMUX)/.test(key)))
  assert.deepEqual(child.args, process.platform === 'win32' ? [] : ['-il'])
  assert.deepEqual(child.writes, [command])
  assert.deepEqual(events, [])
})

test('malformed requests and command control sequences never reach spawn', t => {
  const { sessions, children } = fixture(t)
  for (const request of [
    null, [], false, { cwd: folder }, { serviceId: null }, { serviceId: -1 }, { serviceId: 1.5 },
    { shell: '/bin/sh' }, { tmux: '-bad' }, { tmux: 'bad:name' }, { tmux: 'name\n' },
    { tmux: 'test', command: 'echo example' }, { tmux: 'id;echo hi' }, { tmux: 'a'.repeat(65) },
    ...['\n', '\r', '\t', '\u0000', '\u001b', '\u007f', '\u0085', '\u2028', '\u202e'].map(c => ({ command: `echo 1${c}echo 2` })),
    { command: 'a'.repeat(4097) }, { command: 2 },
  ]) assert.throws(() => sessions.create(root, folder, request))
  assert.equal(children.length, 0)
})

test('session ownership, resize, scoped cleanup and duplicate exits', t => {
  const { sessions, children, events } = fixture(t)
  const id = sessions.create(root, folder, { serviceId: 1 })
  const other = sessions.create(folder, folder, {})
  const local = sessions.create(root, root, {})
  assert.notEqual(id, other)
  assert.throws(() => sessions.input(folder, id, 'x'))
  assert.throws(() => sessions.resize(folder, id, 80, 24))
  assert.throws(() => sessions.close(folder, id))
  assert.throws(() => sessions.input(root, id, 'a'.repeat(65537)))
  assert.throws(() => sessions.input(root, id, {}))
  for (const size of [0, 2.5, 9999, NaN, Infinity]) assert.throws(() => sessions.resize(root, id, size, 24))
  sessions.resize(root, id, 120, 36)
  sessions.input(root, id, '\u0003')
  assert.deepEqual(children[0].size, [120, 36])
  assert.deepEqual(children[0].writes, ['\u0003'])
  assert.equal(sessions.has(root, 1), true)
  sessions.closeAll(root, 1)
  assert.equal(sessions.has(root, 1), false)
  assert.equal(sessions.has(root), true)
  assert.equal(children[0].closed, true)
  children[0].exit({ exitCode: 0 })
  children[0].output('late')
  assert.equal(events.length, 1)
  assert.throws(() => sessions.input(root, id, 'x'))
  children[2].exit({ exitCode: 4 })
  assert.deepEqual(events.at(-1), { id: local, exit: 4 })
  assert.equal(sessions.has(root), false)
  assert.equal(sessions.has(folder), true)
  sessions.closeAll()
  assert.equal(children[1].closed, true)
  assert.equal(sessions.has(), false)
})

test('output pauses until parsed, counts UTF-16, rejects over-credit, tolerates late ACKs', t => {
  const { sessions, children, events } = fixture(t)
  const id = sessions.create(root, folder, {})
  const chunk = '🌊'.repeat(32768)
  children[0].output(chunk)
  children[0].output(chunk)
  assert.equal(events.length, 2)
  assert.equal(children[0].paused, true)
  for (const size of [0, -1, NaN, 1.5, 2 * chunk.length + 1]) assert.throws(() => sessions.ack(id, size))
  sessions.ack(id, chunk.length)
  assert.equal(children[0].paused, true)
  sessions.ack(id, chunk.length)
  assert.equal(children[0].paused, false)
  sessions.close(root, id)
  sessions.ack(id, 1)
})

test('shared mode spawns only a named client; closing never sends server commands', t => {
  const { sessions, children } = fixture(t)
  if (process.platform !== 'darwin') {
    assert.throws(() => sessions.create(root, folder, { tmux: 'test' }), /macOS/)
    return
  }
  t.mock.method(fs, 'accessSync', () => {})
  const id = sessions.create(root, folder, { tmux: 'fixture-1' })
  assert.deepEqual(children[0].args, ['new-session', '-A', '-s', 'fixture-1'])
  sessions.close(root, id)
  assert.equal(children[0].closed, true)
  assert.deepEqual(children[0].writes, [])
  assert.equal(children.length, 1)
})

function isolatedShell(t) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'boetho-pty-'))
  const original = process.env
  process.env = { HOME: home, SHELL: '/bin/zsh', ZDOTDIR: home, PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8' }
  fs.writeFileSync(path.join(home, '.zshrc'), 'PROMPT="fixture> "\nexport FIXTURE_VALUE=profile\n')
  let output = ''
  let resolveExit
  const exited = new Promise(resolve => { resolveExit = resolve })
  const sessions = createPtySessions(event => {
    if (event.data) {
      output += event.data
      sessions.ack(event.id, event.data.length)
    }
    if (event.exit !== undefined) resolveExit(event.exit)
  })
  t.after(() => {
    sessions.closeAll()
    process.env = original
    fs.rmSync(home, { recursive: true, force: true })
  })
  return { home, sessions, exited, output: () => output }
}

const nativeOptions = { skip: process.platform !== 'darwin', timeout: 12000 }

test('two native clients share a disposable tmux session and detach independently', {
  ...nativeOptions, skip: nativeOptions.skip || !fs.existsSync('/opt/homebrew/bin/tmux'),
}, async t => {
  const { execFileSync } = require('node:child_process')
  const { home, sessions, output } = isolatedShell(t)
  // Keep the Unix socket below macOS's 104-byte limit. Use an isolated,
  // explicitly named socket for every control operation, including cleanup.
  const dir = fs.mkdtempSync('/private/tmp/boetho-mux-')
  process.env.TMUX_TMPDIR = dir
  const socket = path.join(dir, `tmux-${process.getuid()}`, 'default')
  const tmux = (...args) => execFileSync('/opt/homebrew/bin/tmux', ['-S', socket, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 2000 }).trim()
  t.after(() => {
    if (fs.existsSync(socket)) tmux('kill-server')
    fs.rmSync(dir, { recursive: true, force: true })
  })
  tmux('-f', '/dev/null', 'new-session', '-d', '-s', 'boetho-test', '-c', home, '/bin/zsh -i')
  const first = sessions.create(home, home, { tmux: 'boetho-test' })
  const second = sessions.create(home, home, { tmux: 'boetho-test' })
  const clients = () => tmux('display-message', '-p', '-t', 'boetho-test', '#{session_attached}')
  await t.waitFor(() => assert.equal(clients(), '2'))
  sessions.input(home, first, 'printf "%s%s\\n" SHARED OK\r')
  await t.waitFor(() => assert.ok(output().split('SHAREDOK').length >= 3))
  sessions.close(home, first)
  await t.waitFor(() => assert.equal(clients(), '1'))
  sessions.close(home, second)
  await t.waitFor(() => assert.equal(clients(), '0'))
})

test('macOS isolated PTY: profile, cwd, draft, Unicode, resizing, high output and exit', nativeOptions, async t => {
  const { home, sessions, exited, output } = isolatedShell(t)
  const id = sessions.create(home, home, { command: 'printf "READY:%s:%s:✓\\n" "$FIXTURE_VALUE" "$PWD"' })
  await t.waitFor(() => assert.ok(output().includes('fixture>')))
  assert.ok(!output().includes('READY:profile:'))
  sessions.resize(home, id, 93, 27)
  sessions.input(home, id, '\rstty size\rprintf "%180000sEND\\n" " "\rexit 7\r')
  assert.equal(await exited, 7)
  assert.ok(output().includes(`READY:profile:${home}:✓`))
  assert.ok(output().includes('27 93'))
  assert.ok(output().includes(' '.repeat(179999) + 'END'))
  assert.equal(sessions.has(home), false)
})

test('macOS isolated PTY: Ctrl+C interrupts a job and closing releases shell and foreground job', nativeOptions, async t => {
  const { home, sessions, output } = isolatedShell(t)
  const id = sessions.create(home, home, {})
  await t.waitFor(() => assert.ok(output().includes('fixture>')))
  sessions.input(home, id, `/bin/sh -c 'echo "first=$$"; exec sleep 10'\r`)
  await t.waitFor(() => assert.match(output(), /first=\d+/))
  sessions.input(home, id, '\u0003')
  await t.waitFor(() => assert.ok(output().split('fixture>').length >= 3))
  sessions.input(home, id, `/bin/sh -c 'echo "shell=$PPID;job=$$"; exec sleep 10'\r`)
  const ids = /shell=(\d+);job=(\d+)/
  await t.waitFor(() => assert.match(output(), ids))
  const pids = ids.exec(output()).slice(1).map(Number)
  sessions.closeAll()
  await t.waitFor(() => {
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  })
})
