const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')

const editors = ['code', 'cursor', 'codium']
const tools = [...editors, 'gh', 'git', 'docker', 'bru', 'dbeaver', 'mailpit', 'php', 'composer', 'npm', 'pnpm', 'yarn', 'bun']
const macApps = {
  code: 'Visual Studio Code.app/Contents/Resources/app/bin/code',
  cursor: 'Cursor.app/Contents/Resources/app/bin/cursor',
  codium: 'VSCodium.app/Contents/Resources/app/bin/codium',
  dbeaver: 'DBeaver.app/Contents/MacOS/dbeaver',
}

function within(root, file) {
  const relative = path.relative(root, file)
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

// Finder launches normally omit Homebrew. Never source a shell profile, run
// --version, or resolve a tool from the project or a relative PATH entry.
async function toolPath(root, env) {
  const dirs = (env.PATH ?? '').split(path.delimiter)
  if (process.platform === 'darwin') dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin')
  const paths = await Promise.all([...new Set(dirs.filter(path.isAbsolute))].map(async (dir) => {
    const real = await fs.realpath(dir).catch(() => null)
    return real && !within(root, real) ? dir : null
  }))
  return paths.filter(Boolean)
}

async function executable(root, dirs, name) {
  const candidates = dirs.map((dir) => path.join(dir, process.platform === 'win32' ? `${name}.exe` : name))
  if (process.platform === 'darwin' && macApps[name]) candidates.push(path.join('/Applications', macApps[name]))
  for (const file of candidates) {
    try {
      const real = await fs.realpath(file)
      if (within(root, real) || !(await fs.stat(real)).isFile()) continue
      await fs.access(real, constants.X_OK)
      return file
    } catch {
      // Absent or inaccessible; try the next directory.
    }
  }
}

async function firstFile(folder, names) {
  for (const name of names) {
    const info = await fs.lstat(path.join(folder, name)).catch(() => null)
    if (info?.isFile() && info.nlink === 1) return name
  }
}

async function manifest(folder, name) {
  let handle
  try {
    if (!await firstFile(folder, [name])) return
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
    handle = await fs.open(path.join(folder, name), flags)
    const info = await handle.stat()
    if (!info.isFile() || info.nlink !== 1 || info.size > 1024 * 1024) return
    const buffer = Buffer.alloc(info.size)
    const { bytesRead } = await handle.read(buffer)
    const json = JSON.parse(buffer.toString('utf8', 0, bytesRead))
    if (json && typeof json === 'object' && !Array.isArray(json)) return json
  } catch {
    // An unreadable or malformed manifest cannot supply commands.
  } finally {
    await handle?.close()
  }
}

async function packageManager(folder, pkg) {
  const locks = {
    'pnpm-lock.yaml': 'pnpm', 'yarn.lock': 'yarn', 'bun.lock': 'bun', 'bun.lockb': 'bun',
    'package-lock.json': 'npm', 'npm-shrinkwrap.json': 'npm',
  }
  const lock = await firstFile(folder, Object.keys(locks))
  if (lock) return locks[lock]
  const declared = typeof pkg.packageManager === 'string' ? pkg.packageManager : ''
  return /^(npm|pnpm|yarn|bun)@/.exec(declared)?.[1] ?? 'npm'
}

function commands(manager, scripts) {
  if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts)) return []
  const result = []
  for (const [name, value] of Object.entries(scripts)) {
    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,79}$/.test(name)) continue
    if (typeof value !== 'string' && !(manager === 'composer' && Array.isArray(value))) continue
    result.push(`${manager} run ${name}`)
    if (result.length === 100) break
  }
  return result
}

async function discover(folder, find) {
  const [installed, pkg, composer, artisan] = await Promise.all([
    Promise.all(tools.map(async (name) => await find(name) ? name : null)),
    manifest(folder, 'package.json'), manifest(folder, 'composer.json'), firstFile(folder, ['artisan']),
  ])
  const available = installed.filter(Boolean)
  const scripts = []
  if (artisan) scripts.push('php artisan route:list', 'php artisan migrate:status', 'php artisan tinker', 'php artisan test')
  if (composer) scripts.push('composer validate', 'composer show', ...commands('composer', composer.scripts))
  if (pkg) scripts.push(...commands(await packageManager(folder, pkg), pkg.scripts))
  return { available, scripts, text: `${available.length} tools found · ${scripts.length} commands for review` }
}

module.exports = { discover, editors, executable, firstFile, toolPath, within }
