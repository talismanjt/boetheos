const fs = require('node:fs/promises')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')

const exec = promisify(execFile)
const skipped = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor'])
const maxDirectories = 1200
const maxDepth = 8

async function inside(workspacePath, projectPath) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) {
    throw new Error('Enter the project’s absolute folder path.')
  }
  const root = await fs.realpath(workspacePath)
  const project = await fs.realpath(projectPath).catch((error) => {
    throw new Error('Boetho could not access that project folder.', { cause: error })
  })
  const relative = path.relative(root, project)
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Choose a project inside the selected workspace.')
  }
  if (!(await fs.stat(project)).isDirectory()) throw new Error('The project folder is unavailable.')
  return project
}

async function readManifest(folder, filename) {
  const manifest = path.join(folder, filename)
  try {
    const info = await fs.lstat(manifest)
    if (!info.isFile() || info.size > 1024 * 1024) return null
    return JSON.parse(await fs.readFile(manifest, 'utf8'))
  } catch {
    return null
  }
}

async function preferredManager(folder, manifest) {
  const manager = /^((?:npm|pnpm|yarn|bun))@/.exec(manifest.packageManager ?? '')?.[1]
  if (manager) return manager
  for (const [file, candidate] of [
    ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lock', 'bun'], ['bun.lockb', 'bun'],
  ]) {
    try {
      await fs.access(path.join(folder, file))
      return candidate
    } catch {
      // Check the next lockfile if this one is absent.
    }
  }
  return 'npm'
}

async function discover(workspacePath) {
  const root = await fs.realpath(workspacePath)
  const applications = []
  const pending = [{ folder: root, depth: 0 }]
  let unreadable = 0
  let checked = 0
  let skippedDepth = false
  while (pending.length && checked < maxDirectories) {
    const { folder, depth } = pending.shift()
    checked++
    let entries
    try {
      entries = await fs.readdir(folder, { withFileTypes: true })
    } catch (error) {
      if (folder === root) throw new Error('Boetho could not read this folder.', { cause: error })
      unreadable++
      continue
    }
    const manifest = await readManifest(folder, 'package.json')
    const scripts = ['dev', 'start'].filter((script) => typeof manifest?.scripts?.[script] === 'string')
    const composer = entries.some((entry) => entry.isFile() && entry.name === 'artisan')
      ? await readManifest(folder, 'composer.json') : null
    if (typeof composer?.require?.['laravel/framework'] === 'string') {
      applications.push({
        name: typeof composer.name === 'string' && composer.name.length <= 120
          ? composer.name : path.basename(folder),
        path: folder,
        command: 'php artisan serve --host=127.0.0.1 --port=8000',
        port: 8000,
      })
    } else if (scripts.length) {
      const manager = await preferredManager(folder, manifest)
      applications.push({
        name: typeof manifest.name === 'string' && manifest.name.length <= 120
          ? manifest.name : path.basename(folder),
        path: folder,
        command: `${manager} run ${scripts[0]}`,
        scripts,
        port: null,
      })
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || skipped.has(entry.name)) continue
      if (depth >= maxDepth) {
        skippedDepth = true
        continue
      }
      if (pending.length + checked >= maxDirectories) {
        skippedDepth = true
        continue
      }
      pending.push({ folder: path.join(folder, entry.name), depth: depth + 1 })
    }
  }
  return {
    name: path.basename(root) || root,
    path: root,
    applications: applications.sort((a, b) => a.path.localeCompare(b.path)),
    ...(unreadable || skippedDepth ? {
      warning: [unreadable && `${unreadable} unreadable folder(s) skipped.`,
        skippedDepth && 'The scan reached its depth or folder limit.'].filter(Boolean).join(' '),
    } : {}),
  }
}

async function checkUpdates(projectPath, workspacePath) {
  const cwd = await inside(workspacePath, projectPath)
  const git = (args) => exec('git', args, {
    cwd, timeout: 20_000, maxBuffer: 65536,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })
  try {
    await git(['rev-parse', '--verify', '@{upstream}'])
    await git(['fetch', '--quiet', '--no-recurse-submodules'])
    const { stdout } = await git(['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])
    const [ahead, behind] = stdout.trim().split(/\s+/).map(Number)
    return { status: behind > 0 ? 'behind' : 'current', ahead, behind }
  } catch {
    return {
      status: 'unavailable', ahead: 0, behind: 0,
      message: 'Git could not fetch the upstream. Check that this branch tracks a remote you can access.',
    }
  }
}

module.exports = { inside, discover, checkUpdates }
