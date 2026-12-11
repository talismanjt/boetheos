const { execFile } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')

const execute = promisify(execFile)

function terminalProfiles(platform, { LOCALAPPDATA, SystemRoot }) {
  if (platform === 'darwin') {
    return [
      { id: 'mac-terminal', label: 'Terminal', launch: (folder) => [
        '/usr/bin/open', ['-a', '/System/Applications/Utilities/Terminal.app', folder],
      ] },
      { id: 'ghostty', label: 'Ghostty', launch: (folder) => [
        '/usr/bin/open', ['-n', '-b', 'com.mitchellh.ghostty', '--args', `--working-directory=${folder}`],
      ] },
    ]
  }
  if (platform === 'win32' && LOCALAPPDATA && SystemRoot) {
    const terminal = path.win32.join(LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'wt.exe')
    const system = path.win32.join(SystemRoot, 'System32')
    return [
      { id: 'windows-terminal', label: 'Windows Terminal (default profile)', launch: () => [terminal, ['new-tab', '-d', '.']] },
      { id: 'powershell', label: 'Windows Terminal · PowerShell', launch: () => [
        terminal, ['new-tab', '-d', '.', path.win32.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoLogo'],
      ] },
      { id: 'cmd', label: 'Windows Terminal · Command Prompt', launch: () => [
        terminal, ['new-tab', '-d', '.', path.win32.join(system, 'cmd.exe')],
      ] },
    ]
  }
  return []
}

function createTerminalSettings(file, { platform = process.platform, env = process.env, run = execute } = {}) {
  const supported = terminalProfiles(platform, env)
  let writes = Promise.resolve()

  async function get() {
    await writes.catch(() => {})
    const saved = await fs.readFile(file, 'utf8').then((value) => value.trim()).catch((error) => {
      if (error.code === 'ENOENT') return ''
      throw error
    })
    return {
      profile: supported.find(({ id }) => id === saved)?.id ?? supported[0]?.id ?? '',
      profiles: supported.map(({ id, label }) => ({ id, label })),
    }
  }

  async function set(id) {
    if (!supported.some((profile) => profile.id === id)) throw new Error('Choose a supported terminal profile.')
    const save = writes.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true })
      const temporary = `${file}.${randomUUID()}.tmp`
      try {
        await fs.writeFile(temporary, id, { flag: 'wx', mode: 0o600 })
        await fs.rename(temporary, file)
      } finally {
        await fs.rm(temporary, { force: true })
      }
    })
    writes = save
    await save
  }

  async function open(resolveFolder) {
    const { profile } = await get()
    const selected = supported.find(({ id }) => id === profile)
    if (!selected) throw new Error('Opening a terminal is unavailable on this platform.')
    const folder = await resolveFolder()
    const [file, args] = selected.launch(folder)
    try {
      await run(file, args, { cwd: folder, shell: false, timeout: 10_000, windowsHide: true })
    } catch {
      throw new Error(`Could not open ${selected.label}. Check that it is installed or choose another terminal in App settings.`)
    }
  }

  return { get, set, open }
}

module.exports = { createTerminalSettings }
