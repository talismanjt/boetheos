const { createHash, randomUUID } = require('node:crypto')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')
const { inside } = require('./workspaces.cjs')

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

async function writeEnv(workspacePath, projectPath, folder, bytes, revision, name) {
  if (await projectDirectory(workspacePath, projectPath) !== folder) throw changed(name)
  if ((await readFile(folder, name)).revision !== revision) throw changed(name)

  const location = path.join(folder, name)
  const staging = path.join(folder, `.env.boetho.${randomUUID()}.tmp`)
  const file = await fs.open(staging, 'wx', 0o600)
  try {
    try {
      await file.writeFile(bytes)
      await file.sync()
    } finally {
      await file.close()
    }

    if (await projectDirectory(workspacePath, projectPath) !== folder) throw changed(name)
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

async function saveEnv(workspacePath, projectPath, content, revision, name = '.env') {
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
  const folder = await projectDirectory(workspacePath, projectPath)
  const key = path.join(folder, name)
  const prior = pendingWrites.get(key) ?? Promise.resolve()
  const bytes = Buffer.from(content, 'utf8')
  const saving = prior.catch(() => {}).then(() => writeEnv(workspacePath, projectPath, folder, bytes, revision, name))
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

module.exports = { readEnv, saveEnv, listEnvVariants, readEnvVariant, detectProjectFramework }
