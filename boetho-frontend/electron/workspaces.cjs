const fs = require('node:fs/promises')
const path = require('node:path')
const skipped = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor', 'release'])
const maxDirectories = 1200
const maxDepth = 8

async function inside(workspacePath, projectPath) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) {
    throw new Error('Enter the project’s absolute folder path.')
  }
  const root = await fs.realpath(workspacePath)
  const project = await fs.realpath(projectPath).catch((error) => {
    throw new Error('Boetheos could not access that project folder.', { cause: error })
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

function projectName(folder, manifestName, role) {
  const folderName = path.basename(folder)
  const packageName = typeof manifestName === 'string' ? manifestName.split('/').at(-1) : ''
  const generic = /^(?:app|backend|frontend|laravel|server|client|api|web)$/i
  const source = packageName && !generic.test(packageName) ? packageName : folderName
  const label = source
    .replace(/front[-_]end/gi, 'frontend')
    .replace(/back[-_]end/gi, 'backend')
    .replace(/[-_]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    .slice(0, 200)
  return new RegExp(`\\b${role}\\b`, 'i').test(label) ? label : `${label} · ${role}`
}

async function reverbPort(folder) {
  try {
    const config = path.join(folder, '.env')
    const file = await fs.lstat(config)
    if (!file.isFile() || file.size > 1024 * 1024) return 8080
    const text = await fs.readFile(config, 'utf8')
    const port = Number(text.match(/^\s*REVERB_SERVER_PORT\s*=\s*['"]?(\d+)['"]?\s*(?:#.*)?$/m)?.[1])
    return validPort(port) ? port : 8080
  } catch {
    return 8080
  }
}

function validPort(port) {
  return Number.isInteger(port) && port > 0 && port <= 65535
}

function nodeRole(folder, manifest, script) {
  if (/^(?:vite|next|nuxt|astro|react-scripts)\b/.test(script)) return 'Frontend'
  const name = `${path.basename(folder)} ${typeof manifest.name === 'string' ? manifest.name : ''}`
  if (/\b(?:back[-_]?end|server|api)\b/i.test(name)) return 'Backend'
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies }
  if (['express', 'fastify', '@nestjs/core', 'koa', '@hapi/hapi'].some((dependency) => dependencies[dependency])) {
    return 'Backend'
  }
  return 'Frontend'
}

function nonDuplicatePorts(candidates) {
  const ports = new Set(candidates.map(({ application }) => application.port))
  return candidates.map(({ application, autoPort, commandFor }) => {
    if (autoPort == null) return application
    let number = autoPort
    while (ports.has(number)) {
      number = number === 65535 ? 1024 : number + 1
    }
    ports.add(number)
    return { ...application, port: number, command: commandFor(number) }
  })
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
      if (folder === root) throw new Error('Boetheos could not read this folder.', { cause: error })
      unreadable++
      continue
    }
    const manifest = await readManifest(folder, 'package.json')
    const scripts = ['dev', 'start'].filter((script) => typeof manifest?.scripts?.[script] === 'string')
    const composer = entries.some((entry) => entry.isFile() && entry.name === 'artisan')
      ? await readManifest(folder, 'composer.json') : null
    if (typeof composer?.require?.['laravel/framework'] === 'string') {
      const name = projectName(folder, composer.name, 'Backend')
      applications.push({
        application: { name, path: folder },
        autoPort: 8000,
        commandFor: (port) => `php artisan serve --host=127.0.0.1 --port=${port}`,
      })
      if (composer.require['laravel/reverb'] || composer['require-dev']?.['laravel/reverb'] ||
          await fs.stat(path.join(folder, 'config/reverb.php')).then((file) => file.isFile(), () => false)) {
        applications.push({
          application: { name: `${name} · Reverb`, path: folder },
          autoPort: await reverbPort(folder),
          commandFor: (port) => `php artisan reverb:start --host=127.0.0.1 --port=${port}`,
        })
      }
      const composerScripts = Object.values(composer.scripts ?? {}).flat()
      const queue = composerScripts.some((script) => typeof script === 'string' && /\bqueue:listen\b/.test(script))
        ? 'queue:listen' : 'queue:work'
      applications.push({
        application: {
          name: `${name} · Queue Worker`, path: folder, command: `php artisan ${queue} --no-interaction`, port: null,
        },
      })
    }
    if (scripts.length) {
      const manager = await preferredManager(folder, manifest)
      const command = `${manager} run ${scripts[0]}`
      const script = manifest.scripts[scripts[0]].trim()
      const declared = script.match(/(?:^|\s)--port(?:=|\s+)['"]?(\d+)['"]?(?=\s|$)/)
      const short = /^(?:next|vite)\b/.test(script) && script.match(/(?:^|\s)-p(?:=|\s+)['"]?(\d+)['"]?(?=\s|$)/)
      const declaredPort = Number((declared || short)?.[1])
      const simpleVite = /^vite(?:\s+(?:dev|serve))?(?:\s+--[\w-]+(?:=[\w.-]+)?)*$/.test(script)
      applications.push({
        application: {
          name: projectName(folder, manifest.name, nodeRole(folder, manifest, script)),
          path: folder, command, scripts, port: validPort(declaredPort) ? declaredPort : null,
        },
        ...(simpleVite && !validPort(declaredPort) ? {
          autoPort: 5173,
          commandFor: (port) => `${command}${manager === 'npm' ? ' --' : ''} --port ${port} --strictPort`,
        } : {}),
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
    applications: nonDuplicatePorts(applications.sort((a, b) =>
      a.application.path.localeCompare(b.application.path))),
    ...(unreadable || skippedDepth ? {
      warning: [unreadable && `${unreadable} unreadable folder(s) skipped.`,
        skippedDepth && 'The scan reached its depth or folder limit.'].filter(Boolean).join(' '),
    } : {}),
  }
}

module.exports = { inside, discover }
