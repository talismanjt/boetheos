const { execFile, spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')

const execute = promisify(execFile)

function launchDetached(file, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { ...options, detached: true, stdio: 'ignore' })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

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
      { id: 'windows-terminal', label: 'Windows Terminal (default profile)',
        launch: () => [terminal, ['new-tab', '-d', '.']],
        fallback: [path.win32.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoLogo']],
      },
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

function createTerminalSettings(file, {
  platform = process.platform, env = process.env, run = platform === 'win32' ? launchDetached : execute, stat = fs.stat,
} = {}) {
  const supported = terminalProfiles(platform, env)
  const nativePath = platform === 'win32' ? path.win32 : path.posix
  const extension = platform === 'darwin' ? 'app' : platform === 'win32' ? 'exe' : ''
  let writes = Promise.resolve()
  let preferenceRevision = 0
  let picking = false

  function isApplicationPath(application) {
    return extension && typeof application === 'string' && nativePath.isAbsolute(application) &&
      (platform !== 'win32' || nativePath.parse(application).root.length >= 3) &&
      nativePath.extname(application).toLowerCase() === `.${extension}`
  }

  async function read() {
    await writes.catch(() => {})
    const saved = await fs.readFile(file, 'utf8').then((value) => value.trim()).catch((error) => {
      if (error.code === 'ENOENT') return ''
      throw error
    })
    if (saved.startsWith('{')) {
      try {
        const { application } = JSON.parse(saved)
        if (isApplicationPath(application)) return { application }
      } catch {
        // Reset to the default if the preference file is damaged.
      }
    }
    return { profile: supported.find(({ id }) => id === saved) ?? supported[0] }
  }

  async function get() {
    const { application, profile } = await read()
    return {
      available: Boolean(extension),
      label: application ? nativePath.basename(application, nativePath.extname(application)) : profile?.label ?? '',
      application: application ?? null,
      isDefault: !application && profile === supported[0],
    }
  }

  async function write(preference) {
    preferenceRevision++
    const save = writes.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true })
      const temporary = `${file}.${randomUUID()}.tmp`
      try {
        await fs.writeFile(temporary, preference, { flag: 'wx', mode: 0o600 })
        await fs.rename(temporary, file)
      } finally {
        await fs.rm(temporary, { force: true })
      }
    })
    writes = save
    await save
  }

  async function validateApplication(application) {
    const selected = isApplicationPath(application) ? await stat(application).catch(() => null) : null
    if (platform === 'darwin' ? !selected?.isDirectory() : !selected?.isFile()) {
      throw new Error(platform === 'darwin' ? 'Choose a macOS application (.app).' : 'Choose a Windows executable (.exe).')
    }
  }

  async function choose(showDialog) {
    if (!extension || picking) return null
    picking = true
    try {
      const result = await showDialog({
        title: 'Choose a terminal application',
        defaultPath: platform === 'darwin' ? '/Applications' : env.ProgramFiles,
        buttonLabel: 'Choose terminal app',
        properties: ['openFile'],
        filters: [{ name: platform === 'darwin' ? 'Applications' : 'Executables', extensions: [extension] }],
      })
      if (result.canceled || result.filePaths.length !== 1) return null
      const [application] = result.filePaths
      await validateApplication(application)
      await write(JSON.stringify({ application }))
      return get()
    } finally {
      picking = false
    }
  }

  async function reset() {
    if (!extension) return get()
    await write(supported[0]?.id ?? '')
    return get()
  }

  async function open(resolveFolder) {
    const revision = preferenceRevision
    const { application, profile } = await read()
    if (!application && !profile) throw new Error('Opening a terminal is unavailable on this platform.')
    const label = application ? nativePath.basename(application) : profile.label
    const unavailable = `Could not open ${label}. Check that it is installed or choose another terminal in App settings.`
    if (application) await validateApplication(application).catch(() => { throw new Error(unavailable) })

    async function launch(command) {
      const folder = await resolveFolder()
      if (revision !== preferenceRevision) throw new Error('The terminal preference changed. Open the terminal again.')
      const [executable, args] = command(folder)
      const options = { cwd: folder, shell: false, ...(platform === 'darwin' ? { timeout: 10_000 } : {}) }
      try {
        await run(executable, args, options)
        return null
      } catch (error) {
        return error
      }
    }

    const command = application ? applicationCommand(platform, nativePath, application) : profile.launch
    const error = await launch(command)
    if (!error) return
    if (error.code === 'ENOENT' && profile?.fallback && !await launch(() => profile.fallback)) return
    throw new Error(unavailable)
  }

  return { get, choose, reset, open }
}

function applicationCommand(platform, nativePath, application) {
  const name = nativePath.basename(application).toLowerCase()
  if (platform === 'win32') {
    const args = name === 'wt.exe' || name === 'windowsterminal.exe' ? ['new-tab', '-d', '.'] : []
    return () => [application, args]
  }
  if (name === 'ghostty.app') {
    return (folder) => ['/usr/bin/open', ['-n', '-a', application, '--args', `--working-directory=${folder}`]]
  }
  return (folder) => ['/usr/bin/open', ['-a', application, folder]]
}

module.exports = { createTerminalSettings }
