const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { createTerminalSettings } = require('../terminal.cjs')

test('terminal selection persists and only fixed profiles may launch', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'boetheos-terminal-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const settings = path.join(directory, 'preferences', 'terminal-profile')
  const calls = []
  const options = { platform: 'darwin', run: async (...args) => calls.push(args) }
  const terminal = createTerminalSettings(settings, options)
  assert.equal((await terminal.get()).profile, 'mac-terminal')
  await assert.rejects(terminal.set('/bin/sh'), /supported terminal profile/)
  await terminal.set('ghostty')
  const reopened = createTerminalSettings(settings, options)
  assert.equal((await reopened.get()).profile, 'ghostty')

  const scopedFolder = path.join(directory, 'spaces; $(literal)')
  await reopened.open(async () => scopedFolder)
  assert.deepEqual(calls[0].slice(0, 2), [
    '/usr/bin/open', ['-n', '-b', 'com.mitchellh.ghostty', '--args', `--working-directory=${scopedFolder}`],
  ])
  assert.equal(calls[0][2].cwd, scopedFolder)
  assert.equal(calls[0][2].shell, false)
  await assert.rejects(reopened.open(async () => { throw new Error('Unowned service') }), /Unowned service/)
  assert.equal(calls.length, 1)
})

test('Windows Terminal receives a fixed directory argument and a scoped current directory', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'boetheos-terminal-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const folder = 'C:\\Work\\service;literal'
  const terminal = createTerminalSettings(path.join(directory, 'profile'), {
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\Developer\\AppData\\Local', SystemRoot: 'C:\\Windows' },
    run: async (file, args, options) => {
      assert.match(file, /WindowsApps\\wt\.exe$/)
      assert.deepEqual(args, ['new-tab', '-d', '.'])
      assert.equal(options.cwd, folder)
      assert.equal(options.shell, false)
    },
  })
  await terminal.open(async () => folder)
})
