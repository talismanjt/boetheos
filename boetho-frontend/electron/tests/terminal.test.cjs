const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { createTerminalSettings } = require('../terminal.cjs')

async function settingsFile(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'boetheos-terminal-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  return path.join(directory, 'terminal-profile')
}

function picked(application) {
  return { canceled: false, filePaths: [application] }
}

test('macOS selects one application package directly and persists it without launching it', async (t) => {
  const file = await settingsFile(t)
  const directory = path.dirname(file)
  const customApp = path.join(directory, 'Custom Terminal; literal.App')
  await fs.mkdir(customApp)
  const calls = []
  const options = { platform: 'darwin', run: async (...args) => calls.push(args) }
  const terminal = createTerminalSettings(file, options)
  assert.deepEqual(await terminal.get(), { available: true, label: 'Terminal', application: null, isDefault: true })
  const choice = await terminal.choose(async (dialog) => {
    assert.deepEqual(dialog.properties, ['openFile'])
    assert.deepEqual(dialog.filters, [{ name: 'Applications', extensions: ['app'] }])
    assert.equal(dialog.defaultPath, '/Applications')
    return picked(customApp)
  })
  assert.deepEqual(choice, { available: true, label: 'Custom Terminal; literal', application: customApp, isDefault: false })
  assert.equal(calls.length, 0)
  assert.equal(await terminal.choose(async () => ({ canceled: true, filePaths: [] })), null)
  const reopened = createTerminalSettings(file, options)
  assert.deepEqual(await reopened.get(), choice)

  const folder = path.join(directory, 'repo; literal')
  await assert.rejects(reopened.open(async () => { throw new Error('Unowned service') }), /Unowned service/)
  assert.equal(calls.length, 0)
  await reopened.open(async () => folder)
  assert.deepEqual(calls, [['/usr/bin/open', ['-a', customApp, folder], { cwd: folder, shell: false, timeout: 10_000 }]])
  assert.equal((await reopened.reset()).isDefault, true)
  assert.equal((await createTerminalSettings(file, options).get()).application, null)
})

test('macOS still supports legacy Ghostty and opens a browsed Ghostty in the service folder', async (t) => {
  const file = await settingsFile(t)
  await fs.writeFile(file, 'ghostty')
  const calls = []
  const terminal = createTerminalSettings(file, { platform: 'darwin', run: async (...args) => calls.push(args) })
  assert.deepEqual(await terminal.get(), { available: true, label: 'Ghostty', application: null, isDefault: false })
  await terminal.open(async () => '/service')
  assert.deepEqual(calls[0][1], ['-n', '-b', 'com.mitchellh.ghostty', '--args', '--working-directory=/service'])

  const customApp = path.join(path.dirname(file), 'Ghostty.app')
  await fs.mkdir(customApp)
  await terminal.choose(async () => picked(customApp))
  await terminal.open(async () => '/service')
  assert.deepEqual(calls[1][1], ['-n', '-a', customApp, '--args', '--working-directory=/service'])
})

test('Windows chooses a custom executable or Windows Terminal and sets a scoped current directory', async (t) => {
  const file = await settingsFile(t)
  const folder = 'C:\\Work\\service;literal'
  const application = 'D:\\Local Apps\\Custom Terminal.EXE'
  const windowsTerminal = 'D:\\Local Apps\\WindowsTerminal.exe'
  const calls = []
  const options = {
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\Developer\\AppData\\Local', SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files' },
    stat: async (file) => ({ isFile: () => [application, windowsTerminal].includes(file) }),
    run: async (...args) => calls.push(args),
  }
  const terminal = createTerminalSettings(file, options)
  const selected = await terminal.choose(async (dialog) => {
    assert.deepEqual(dialog.properties, ['openFile'])
    assert.deepEqual(dialog.filters, [{ name: 'Executables', extensions: ['exe'] }])
    assert.equal(dialog.defaultPath, options.env.ProgramFiles)
    return picked(application)
  })
  assert.equal(selected.label, 'Custom Terminal')
  assert.equal(selected.application, application)
  const reopened = createTerminalSettings(file, options)
  await reopened.open(async () => folder)
  assert.deepEqual(calls[0], [application, [], { cwd: folder, shell: false }])

  await reopened.choose(async () => picked(windowsTerminal))
  await reopened.open(async () => folder)
  assert.deepEqual(calls[1], [windowsTerminal, ['new-tab', '-d', '.'], { cwd: folder, shell: false }])

  await fs.writeFile(file, 'powershell')
  assert.equal((await reopened.get()).label, 'Windows Terminal · PowerShell')
  await reopened.open(async () => folder)
  assert.deepEqual(calls[2][1], ['new-tab', '-d', '.', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoLogo'])

  assert.equal((await reopened.reset()).isDefault, true)
  await reopened.open(async () => folder)
  assert.match(calls[3][0], /WindowsApps\\wt\.exe$/)
  assert.deepEqual(calls[3][1], ['new-tab', '-d', '.'])
})

test('invalid or removed applications fail without changing the saved selection or launching another program', async (t) => {
  const file = await settingsFile(t)
  const directory = path.dirname(file)
  const application = path.join(directory, 'Valid.app')
  const invalidPackage = path.join(directory, 'Wrong.app')
  await fs.mkdir(application)
  await fs.writeFile(invalidPackage, 'ordinary file')
  const terminal = createTerminalSettings(file, { platform: 'darwin', run: async () => assert.fail('Unexpected launch') })

  await terminal.choose(async () => picked(application))
  for (const invalid of [invalidPackage, '/missing.app', 'relative.app', directory]) {
    await assert.rejects(terminal.choose(async () => picked(invalid)), /Choose a macOS application/)
    assert.equal((await terminal.get()).application, application)
  }
  assert.equal(await terminal.choose(async () => ({ canceled: false, filePaths: [application, invalidPackage] })), null)
  await fs.rmdir(application)
  await assert.rejects(terminal.open(async () => directory), /Could not open Valid\.app/)
})

test('terminal chooser never scans or opens a second picker while one is active', async (t) => {
  const file = await settingsFile(t)
  const terminal = createTerminalSettings(file, { platform: 'darwin' })
  let cancel
  const picking = terminal.choose(() => new Promise((resolve) => { cancel = resolve }))
  assert.equal(await terminal.choose(() => assert.fail('Unexpected picker')), null)
  cancel({ canceled: true, filePaths: [] })
  assert.equal(await picking, null)

  const unsupported = createTerminalSettings(file, { platform: 'linux' })
  assert.equal((await unsupported.get()).available, false)
  assert.equal(await unsupported.choose(() => assert.fail('Unexpected picker')), null)
})

test('Windows uses system PowerShell when the default Windows Terminal executable is missing', async (t) => {
  const file = await settingsFile(t)
  const folder = 'C:\\Work\\service'
  const calls = []
  const terminal = createTerminalSettings(file, {
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\Developer\\AppData\\Local', SystemRoot: 'C:\\Windows' },
    run: async (...args) => {
      calls.push(args)
      if (args[0].endsWith('wt.exe')) throw Object.assign(new Error('Missing executable'), { code: 'ENOENT' })
    },
  })
  let scopes = 0
  await terminal.open(async () => {
    scopes++
    return folder
  })
  assert.equal(scopes, 2)
  assert.deepEqual(calls[1], ['C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', ['-NoLogo'], { cwd: folder, shell: false }])
})

test('an in-flight launch stops if its terminal preference changes before workspace authorization returns', async (t) => {
  const file = await settingsFile(t)
  const terminal = createTerminalSettings(file, { platform: 'darwin', run: async () => assert.fail('Unexpected launch') })
  let resolveScope
  let checkScope
  const scopeChecked = new Promise((resolve) => { checkScope = resolve })
  const opening = terminal.open(() => {
    checkScope()
    return new Promise((resolve) => { resolveScope = resolve })
  })
  await scopeChecked
  await terminal.reset()
  resolveScope(path.dirname(file))
  await assert.rejects(opening, /terminal preference changed/)
})
