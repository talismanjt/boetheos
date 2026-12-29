const { createHash, randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')
const { inside } = require('./workspaces.cjs')

const exec = promisify(execFile)
const setupFiles = new Set(['.env', '.env.local', '.env.development', '.env.development.local'])
const maxBytes = 256 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const pendingWrites = new Map()
const statOptions = { bigint: true }

function version(info, bytes) {
  return createHash('sha256')
    .update([info.dev, info.ino, info.size, info.ctimeNs, info.mtimeNs].join(':'))
    .update(bytes)
    .digest('hex')
}

function changed(name) {
  return new Error(`${name} changed on disk. Reload it before saving.`)
}

async function projectDirectory(workspacePath, projectPath) {
  if (typeof workspacePath !== 'string' || !path.isAbsolute(workspacePath)) {
    throw new Error('Choose a workspace before editing environment files.')
  }
  const folder = await inside(workspacePath, projectPath)
  const root = await fs.realpath(workspacePath)
  const relative = path.relative(workspacePath, projectPath)
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Choose a project inside the selected workspace.')
  }

  let directory = root
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    directory = path.join(directory, segment)
    if (!(await fs.lstat(directory)).isDirectory()) {
      throw new Error('Environment files must be in a regular project folder.')
    }
  }
  if (path.relative(directory, folder)) {
    throw new Error('Environment files must be in a regular project folder.')
  }
  return folder
}

function ensureRegular(info, filename) {
  if (!info.isFile() || info.nlink !== 1n) {
    throw new Error(`${filename} must be a regular file with a single link.`)
  }
  if (info.size > BigInt(maxBytes)) {
    throw new Error(`${filename} exceeds the 256 KB editor limit.`)
  }
}

async function readFile(folder, name) {
  const location = path.join(folder, name)
  let before
  try {
    before = await fs.lstat(location, statOptions)
  } catch (error) {
    if (error.code === 'ENOENT') return { content: null, revision: null }
    throw error
  }
  ensureRegular(before, name)

  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0)
  const file = await fs.open(location, flags)
  try {
    const opened = await file.stat(statOptions)
    ensureRegular(opened, name)
    if (opened.dev !== before.dev || opened.ino !== before.ino) {
      throw new Error(`${name} changed while opening it. Reload it and try again.`)
    }
    const buffer = Buffer.alloc(maxBytes + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, null)
      if (bytesRead === 0) break
      length += bytesRead
    }
    if (length > maxBytes) throw new Error(`${name} exceeds the 256 KB editor limit.`)
    const after = await file.stat(statOptions)
    const current = await fs.lstat(location, statOptions)
    ensureRegular(current, name)
    if (after.mtimeNs !== opened.mtimeNs || after.ctimeNs !== opened.ctimeNs ||
        after.size !== BigInt(length) || current.dev !== opened.dev || current.ino !== opened.ino) {
      throw new Error(`${name} changed while reading it. Reload it and try again.`)
    }
    const bytes = buffer.subarray(0, length)
    let content
    try {
      content = utf8.decode(bytes)
    } catch {
      throw new Error(`${name} must contain UTF-8 text.`)
    }
    if (content.includes('\0')) throw new Error(`${name} must contain UTF-8 text.`)
    return { content, revision: version(after, bytes) }
  } finally {
    await file.close()
  }
}

async function readEnv(workspacePath, projectPath) {
  const folder = await projectDirectory(workspacePath, projectPath)
  const [env, example] = await Promise.all([readFile(folder, '.env'), readFile(folder, '.env.example')])
  return { ...env, example: example.content }
}

// Setup is stricter than the standalone editor. A missing Git installation,
// repository outside the workspace or uncertain ignore check is not permission.
async function setupDestination(workspacePath, folder, name) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  const git = (...args) => exec('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: folder, timeout: 4000, maxBuffer: 16384, windowsHide: true,
    env: { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '' },
  })
  const { stdout } = await git('rev-parse', '--show-toplevel')
  const root = await inside(workspacePath, stdout.replace(/\r?\n$/, ''))
  const tracked = await git('ls-files', '--cached', '-z', '--', `:(icase,literal)${name}`)
  if (tracked.stdout) throw new Error('Tracked environment file.')
  // Without --no-index Git also excludes tracked paths from this check.
  await git('check-ignore', '-q', '--', name)
  return root
}

function developmentOnly(content) {
  // Even an ignored .env can belong to a deployment. Don't surface its values
  // or guess the meaning of interpolated, quoted multiline or custom stages.
  return content.split(/\r\n?|\n/).every(line => {
    const stage = /^\s*(?:export\s+)?(?:APP_ENV|NODE_ENV|APP_STAGE|ENVIRONMENT)\s*=(.*)$/i.exec(line)
    return !stage || /^(["']?)(?:local|development|dev)?\1\s*(?:#.*)?$/i.test(stage[1].trim())
  })
}

const unsafeDestination = 'Use an untracked file ignored by Git inside the workspace. Check the repository and its ignore rules.'
const unsafeFile = 'Use a regular UTF-8 file up to 256 KB, without links.'
const unsafeStage = 'Check the environment name manually. Setup only edits local development files.'

const targetPorts = new Set(['app', 'site', 'frontend', 'api', 'reverb'])

function validTargets(targets) {
  return targets && Object.getPrototypeOf(targets) === Object.prototype &&
    Object.entries(targets).every(([key, value]) => key === 'laravel' ? typeof value === 'boolean' :
      targetPorts.has(key) && (value === undefined || (Number.isInteger(value) && value >= 1 && value <= 65535)))
}

// Deliberately narrower than the general editor. If even one assignment is
// ambiguous we cannot reliably exclude duplicates or keys inside quoted data.
function setupEntry(text, line) {
  const match = /^([ \t]*(?:export[ \t]+)?([A-Za-z_][\w.-]{0,127})[ \t]*=)([ \t]*)(.*)$/.exec(text)
  if (!match) return
  const [, prefix, key, padding, rest] = match
  const quoted = /^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')([ \t]*(?:#.*)?)$/.exec(rest)
  if (quoted) return { line, key, prefix: prefix + padding, quote: rest[0], value: quoted[1].slice(1, -1), suffix: quoted[2] }
  const hash = rest.indexOf('#')
  if (hash > 0 && !/[ \t]/.test(rest[hash - 1])) return
  const value = (hash < 0 ? rest : rest.slice(0, hash)).trimEnd()
  if (/['"`]|\\$/.test(value)) return
  return { line, key, prefix: prefix + padding, quote: '', value, suffix: rest.slice(value.length) }
}

function setupDocument(source, template, targets) {
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const parts = source.slice(bom.length).split(/(\r\n?|\n)/)
  const entries = new Map()
  const duplicates = new Set()
  const warnings = []
  const changes = []
  for (let line = 0; line < parts.length; line += 2) {
    if (/^\s*(?:#|$)/.test(parts[line])) continue
    const entry = setupEntry(parts[line], line)
    if (!entry) {
      warnings.push('This file includes ambiguous or multiline assignments. Review it manually.')
      return { review: { blocked: true, keys: [], changes, warnings } }
    }
    if (entries.has(entry.key)) duplicates.add(entry.key)
    entries.set(entry.key, entry)
  }
  for (const key of duplicates) entries.delete(key)
  if (duplicates.size) warnings.push('Review duplicate keys manually. They are excluded from setup.')
  if (entries.has('PORT')) warnings.push('Check PORT manually. Next.js uses the launch command for its listening port.')
  const literal = key => template ? '' : entries.get(key)?.value ?? ''
  if (targets.laravel) {
    if (!literal('APP_KEY')) warnings.push('Set APP_KEY locally before starting Laravel.')
    warnings.push('Verify the Laravel app key and database connection separately.')
  }
  function propose(key, port, numeric = false) {
    if (!port || !entries.has(key)) return
    const old = literal(key)
    // Only these exact loopback forms can contribute to a public proposal.
    const local = /^(http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]))(?::\d{1,5})?(\/(?:api\/?)?)?$/.exec(old)
    if (old && (numeric ? !/^\d{1,5}$/.test(old) : !local)) {
      warnings.push(`Check ${key} manually. Setup only changes literal local settings.`)
      return
    }
    const value = numeric ? String(port) : `${local?.[1] ?? 'http://127.0.0.1'}:${port}${local?.[2] ?? ''}`
    if (old !== value) changes.push({ key, value })
  }
  if (targets.laravel) {
    propose('APP_URL', targets.app)
    propose('FRONTEND_URL', targets.frontend)
  }
  for (const prefix of ['NEXT_PUBLIC_', 'VITE_']) {
    propose(`${prefix}APP_URL`, targets.site)
    propose(`${prefix}SITE_URL`, targets.site)
    propose(`${prefix}API_URL`, targets.api)
    propose(`${prefix}API_BASE_URL`, targets.api)
  }
  if (targets.laravel && targets.reverb) {
    propose('REVERB_SERVER_PORT', targets.reverb, true)
    for (const prefix of ['REVERB_', 'VITE_REVERB_']) {
      if (!entries.has(`${prefix}PORT`)) continue
      if (/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(literal(`${prefix}HOST`)) && literal(`${prefix}SCHEME`) === 'http') {
        propose(`${prefix}PORT`, targets.reverb, true)
      } else warnings.push(`Check ${prefix}PORT separately. Client and server ports can differ.`)
    }
  }
  const keys = [...entries.keys()]
  const review = { keys, changes, warnings, blocked: template && !keys.length }
  function build(selected) {
    const approved = new Map(changes.filter(change => selected.includes(change.key)).map(({ key, value }) => [key, value]))
    if (review.blocked || approved.size !== selected.length || (!template && !approved.size)) throw new Error('Invalid selection.')
    if (template) {
      // Copy keys only. Comments and innocently named defaults can both contain secrets.
      return bom + keys.map(key => `${key}=${approved.get(key) ?? ''}${parts[1] ?? '\n'}`).join('')
    }
    for (const [key, value] of approved) {
      const { line, prefix, quote, suffix } = entries.get(key)
      parts[line] = prefix + quote + value + quote + (suffix.startsWith('#') ? ' ' : '') + suffix
    }
    return bom + parts.join('')
  }
  return { review, build }
}

async function setupFile(folder, name, targets) {
  const { content, revision } = await readFile(folder, name)
  if (content !== null) {
    if (!developmentOnly(content)) return { allowed: false, reason: unsafeStage }
    return { allowed: true, revision, ...setupDocument(content, false, targets) }
  }
  if (name !== '.env') return { allowed: false, reason: 'Only .env can be created during setup.' }
  const example = await readFile(folder, '.env.example')
  if (example.content === null) {
    return { allowed: false, revision: null, reason: 'No .env or .env.example. Configure the project manually if needed.' }
  }
  return { allowed: true, revision, templateRevision: example.revision, ...setupDocument(example.content, true, targets) }
}

async function setupEnvSafety(workspacePath, projectPath, name, targets) {
  if (!setupFiles.has(name)) return { allowed: false, reason: unsafeStage }
  if (!validTargets(targets)) return { allowed: false, reason: 'Review the saved service ports first.' }
  try {
    const folder = await projectDirectory(workspacePath, projectPath)
    try {
      await setupDestination(workspacePath, folder, name)
    } catch {
      return { allowed: false, reason: unsafeDestination }
    }
    const { allowed, reason, revision, templateRevision, review } = await setupFile(folder, name, targets)
    return { allowed, reason, revision, templateRevision, review }
  } catch {
    return { allowed: false, reason: unsafeFile }
  }
}

async function writeEnv(workspacePath, projectPath, folder, bytes, revision, name, setup) {
  if (await projectDirectory(workspacePath, projectPath) !== folder) throw changed(name)
  const current = await readFile(folder, name)
  if (current.revision !== revision) throw changed(name)

  const location = path.join(folder, name)
  let stagingFolder = folder
  if (setup) {
    if (current.content && !developmentOnly(current.content)) throw new Error(unsafeStage)
    const root = await setupDestination(workspacePath, folder, name)
    // An ignore rule for .env doesn't cover random temp names. Keep staging
    // outside the working tree, including in a linked Git worktree.
    const metadata = path.join(root, '.git')
    stagingFolder = (await fs.lstat(metadata)).isDirectory() ? metadata : tmpdir()
  }
  const staging = path.join(stagingFolder, `.env.boetho.${randomUUID()}.tmp`)
  const file = await fs.open(staging, 'wx', 0o600)
  try {
    try {
      await file.writeFile(bytes)
      await file.sync()
    } finally {
      await file.close()
    }

    if (setup) await setupDestination(workspacePath, folder, name)
    if (await projectDirectory(workspacePath, projectPath) !== folder) throw changed(name)
    if (setup && revision === null && (await readFile(folder, '.env.example')).revision !== setup.templateRevision) throw changed(name)
    if ((await readFile(folder, name)).revision !== revision) throw changed(name)
    if (revision === null) {
      try {
        await fs.link(staging, location)
      } catch (error) {
        if (error.code === 'EEXIST') throw changed(name)
        throw error
      }
      await fs.unlink(staging)
    } else {
      await fs.rename(staging, location)
    }

    const saved = await fs.lstat(location, statOptions)
    ensureRegular(saved, name)
    return { revision: version(saved, bytes) }
  } finally {
    await fs.rm(staging, { force: true })
  }
}

async function saveSetupEnv(workspacePath, projectPath, selected, revision, name, targets, templateRevision) {
  if (!setupFiles.has(name)) throw new Error(unsafeStage)
  if (!validTargets(targets) || !Array.isArray(selected) || selected.length > 16 ||
      !selected.every(key => typeof key === 'string' && key.length <= 64)) throw new Error('Review the selected keys and service ports.')
  try {
    const folder = await projectDirectory(workspacePath, projectPath)
    await setupDestination(workspacePath, folder, name)
    const file = await setupFile(folder, name, targets)
    if (file.revision !== revision || file.templateRevision !== templateRevision) throw changed(name)
    if (!file.allowed || !file.build) throw new Error('Review this file manually.')
    return await queueSave(workspacePath, projectPath, file.build(selected), revision, name, { templateRevision })
  } catch (error) {
    // Don't forward Git stderr, OS paths or the submitted content through IPC.
    if (error.message === changed(name).message) throw changed(name)
    throw new Error('Could not save this development file. Check its Git ignore rules, format and permissions, then reload.')
  }
}

async function saveEnv(workspacePath, projectPath, content, revision, name = '.env') {
  return queueSave(workspacePath, projectPath, content, revision, name, false)
}

async function queueSave(workspacePath, projectPath, content, revision, name, setup) {
  if (!isEnvName(name)) throw new Error('Choose a valid environment file.')
  if (name !== '.env' && revision === null) throw changed(name)
  if (typeof content !== 'string' || content.includes('\0') || !content.isWellFormed()) {
    throw new Error(`${name} must contain UTF-8 text.`)
  }
  if (revision !== null && (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision))) {
    throw new Error(`Reload ${name} before saving.`)
  }
  if (Buffer.byteLength(content, 'utf8') > maxBytes) {
    throw new Error(`${name} exceeds the 256 KB editor limit.`)
  }
  if (setup && !developmentOnly(content)) throw new Error(unsafeStage)
  const folder = await projectDirectory(workspacePath, projectPath)
  const key = path.join(folder, name)
  const prior = pendingWrites.get(key) ?? Promise.resolve()
  const bytes = Buffer.from(content, 'utf8')
  const saving = prior.catch(() => {}).then(() => writeEnv(workspacePath, projectPath, folder, bytes, revision, name, setup))
  pendingWrites.set(key, saving)
  try {
    return await saving
  } finally {
    if (pendingWrites.get(key) === saving) pendingWrites.delete(key)
  }
}

function isEnvName(name) {
  return name === '.env' || (typeof name === 'string' && /^\.env\.[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*(?![\s\S])/.test(name) &&
    !/^\.env\.boetho\..+\.tmp$/i.test(name))
}

async function listEnvVariants(workspacePath, projectPath) {
  const folder = await projectDirectory(workspacePath, projectPath)
  const entries = await fs.readdir(folder, { withFileTypes: true })
  return entries.filter((entry) => entry.isFile() && entry.name !== '.env' && isEnvName(entry.name))
    .map((entry) => entry.name).sort((left, right) => left.localeCompare(right))
}

async function readEnvVariant(workspacePath, projectPath, name) {
  if (!isEnvName(name)) throw new Error('Choose a valid environment file.')
  const folder = await projectDirectory(workspacePath, projectPath)
  const file = await readFile(folder, name)
  if (file.content === null && name !== '.env') throw new Error(`${name} is no longer in this project. Reopen the environment editor to refresh the list.`)
  return file
}

async function detectProjectFramework(workspacePath, projectPath) {
  const folder = await projectDirectory(workspacePath, projectPath)
  const artisan = await fs.lstat(path.join(folder, 'artisan')).catch(() => null)
  if (!artisan?.isFile() || artisan.nlink !== 1) return null
  const manifestFile = await readFile(folder, 'composer.json')
  if (manifestFile.content === null) return null
  try {
    const manifest = JSON.parse(manifestFile.content)
    return typeof manifest?.require?.['laravel/framework'] === 'string' ? 'laravel' : null
  } catch {
    return null
  }
}

// Read the actual ignored file once, not the editor's example or a setup
// proposal. An alternate bootstrap/config directory could bypass cache checks.
async function readMigrationInputs(root, folder) {
  if (await projectDirectory(root, folder) !== folder) throw new Error(unsafeFile)
  await setupDestination(root, folder, '.env')
  const optional = name => fs.lstat(path.join(folder, name)).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  // Laravel can select .laravel instead of bootstrap. Even a dangling link
  // could redirect the cache lookup between approval and launch.
  if (await optional('.laravel')) throw new Error(unsafeFile)
  for (const name of ['bootstrap', 'bootstrap/cache', 'config']) {
    const directory = await optional(name)
    if (directory && !directory.isDirectory()) throw new Error(unsafeFile)
  }
  if (await optional('bootstrap/cache/config.php')) throw new Error('Clear cached Laravel configuration first.')

  // Hash configuration by content, not Git checkout timestamps. Unlike these
  // files, even an identical replacement of .env requires a fresh review.
  const configuration = createHash('sha256')
  for (const name of ['artisan', 'composer.json', 'bootstrap/app.php', 'config/app.php', 'config/database.php']) {
    const { content } = await readFile(folder, name)
    if (content === null && (name === 'artisan' || name === 'composer.json')) throw new Error(unsafeFile)
    configuration.update(JSON.stringify([name, content]))
  }
  const { content, revision } = await readFile(folder, '.env')
  if (!content || /\r(?!\n)/.test(content) || !developmentOnly(content)) throw new Error(unsafeStage)
  const vars = new Map()
  for (const line of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (/^[ \t]*(?:#|$)/.test(line)) continue
    if (/[^\S \t]/.test(line)) throw new Error(unsafeFile)
    const entry = setupEntry(line)
    if (!entry || !/^\w+$/.test(entry.key) || vars.has(entry.key) || (!entry.quote && /\s/.test(entry.value))) {
      throw new Error(unsafeFile)
    }
    vars.set(entry.key, entry.value)
  }
  return { vars, revision, configuration: configuration.digest('hex') }
}

module.exports = { readEnv, saveEnv, setupEnvSafety, saveSetupEnv, listEnvVariants, readEnvVariant, detectProjectFramework,
  readMigrationInputs }
