const { execFile, spawn } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')
const { inside } = require('../workspaces.cjs')
const { discover, editors, executable, firstFile, toolPath, within } = require('./discovery.cjs')
const { github, githubLink, compose, port } = require('./summaries.cjs')

const execute = promisify(execFile)
const failures = {
  git: 'Select a Git repository with a checked-out branch and a GitHub.com origin.',
  gh: 'Could not read GitHub status. Check connectivity, repository access and `gh auth status`.',
  docker: 'Could not read Compose status. Start Docker and check `docker compose version` and the project file.',
  bru: 'Bruno failed. Review the collection and its environment in Bruno before retrying.',
}

function failure(name, error) {
  // Never forward a child error: its message can include argv, stderr, remote
  // credentials, HTTP bodies, or interpolated Compose environment variables.
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
    return new Error(`${name} output exceeded 256 KiB. Inspect it directly in a terminal.`)
  }
  if (error.killed || error.code === 'ETIMEDOUT') {
    return new Error(`${name} timed out. Check the tool in a terminal before retrying.`)
  }
  if (name === 'gh') {
    if (error.code === 4 || /401|authentication|auth login|bad credentials/i.test(error.stderr)) {
      return new Error('GitHub login required. Run `gh auth login` in a terminal and retry.')
    }
    if (/offline|no such host|connecting to|network is unreachable|dial tcp/i.test(error.stderr)) {
      return new Error('GitHub is unreachable. Check your network connection and retry.')
    }
  }
  return new Error(failures[name] ?? `Could not launch ${name}. Check its installation and retry.`)
}

function childEnv(env, dirs, root, name) {
  const result = { PATH: dirs.join(path.delimiter), NO_COLOR: '1' }
  for (const key of ['HOME', 'USER', 'LANG', 'TMPDIR', 'TMP', 'TEMP', 'SystemRoot', 'USERPROFILE',
    'APPDATA', 'LOCALAPPDATA', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME']) {
    if (env[key]) result[key] = env[key]
  }
  if (name === 'gh' || name === 'git') {
    Object.assign(result, {
      GIT_CEILING_DIRECTORIES: path.dirname(root), GIT_TERMINAL_PROMPT: '0',
      GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', GH_HOST: 'github.com',
    })
    if (name === 'gh' && env.GH_CONFIG_DIR) result.GH_CONFIG_DIR = env.GH_CONFIG_DIR
  }
  return result
}

function handoff(file, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { ...options, detached: true, stdio: 'ignore' })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

async function editorTarget(root, folder, { editor, file, line }) {
  if (!editors.includes(editor)) throw new Error('Choose Code, Cursor or Codium.')
  if (!Number.isSafeInteger(line) || line < 1 || line > 2147483647) throw new Error('Choose a positive file line number.')
  const invalid = new Error('Choose an existing regular file inside this workspace.')
  if (typeof file !== 'string' || !file || file.length > 4096 || /\p{Cc}/u.test(file)) throw invalid
  const target = path.resolve(folder, file)
  if (!within(root, target)) throw invalid
  const real = await fs.realpath(target).catch(() => null)
  if (!real || !within(root, real) || path.relative(root, real).includes(':')) throw invalid
  const info = await fs.stat(real).catch(() => null)
  if (!info?.isFile()) throw invalid
  return `${real}:${line}`
}

function createToolRunner({
  env = process.env, paths = toolPath, exec = execute, launch = handoff,
  openExternal = (url) => require('electron').shell.openExternal(url),
} = {}) {
  async function open(url) {
    try {
      await openExternal(url)
      return { text: 'Sent to your default browser.' }
    } catch {
      throw new Error('Could not open the link. Check your default browser and retry.')
    }
  }

  return async function runTool(root, folder, action) {
    if (!action || typeof action !== 'object' || Array.isArray(action)) throw new Error('Select a tool action.')
    try {
      root = await fs.realpath(root)
      folder = await inside(root, folder)
    } catch {
      throw new Error('Select an accessible service folder inside the workspace.')
    }
    if (action.kind === 'mailpit') {
      if (!port(action.port)) throw new Error('Enter a local Mailpit port from 1 to 65535.')
      return open(`http://127.0.0.1:${action.port}/`)
    }
    if (action.kind === 'githubOpen') {
      if (!githubLink(action.url)) throw new Error('Choose a GitHub.com pull request or Actions run link.')
      return open(action.url)
    }

    const dirs = await paths(root, env)
    const find = (name) => executable(root, dirs, name)
    async function run(name, args, detached = false) {
      const file = await find(name)
      if (!file) throw new Error(`Install ${name} and add its executable to PATH, then retry.`)
      const options = { cwd: folder, env: childEnv(env, dirs, root, name), shell: false, windowsHide: true }
      try {
        if (detached) return await launch(file, args, options)
        const result = exec(file, args, {
          ...options, timeout: name === 'bru' ? 60_000 : 12_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024,
        })
        result.child?.stdin?.end()
        return (await result).stdout
      } catch (error) {
        throw failure(name, error)
      }
    }

    switch (action.kind) {
      case 'discover':
        return discover(folder, find)
      case 'editor': {
        const target = await editorTarget(root, folder, action)
        await run(action.editor, ['--goto', target], true)
        return { text: `Sent file and line to ${action.editor}.` }
      }
      case 'github':
        return github(run)
      case 'compose':
        return compose(folder, run)
      case 'bruno':
        if (!await firstFile(folder, ['bruno.json', 'opencollection.yml', 'opencollection.yaml'])) {
          throw new Error('Select the reviewed Bruno collection folder containing bruno.json or opencollection.yml.')
        }
        await run('bru', ['run', '--sandbox', 'safe'])
        return { text: 'Bruno completed successfully. Request and response details are not displayed.' }
      case 'dbeaver':
        if (typeof action.connection !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,199}$/.test(action.connection)) {
          throw new Error('Enter only the saved DBeaver connection ID, without credentials or options.')
        }
        await run('dbeaver', ['-con', `id=${action.connection}`], true)
        return { text: 'Sent saved connection ID to DBeaver.' }
      default:
        throw new Error('Unsupported tool. Choose an action from the tools list.')
    }
  }
}

module.exports = { runTool: createToolRunner(), createToolRunner }
