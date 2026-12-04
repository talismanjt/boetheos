const { createHash, randomUUID } = require('node:crypto')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')

const excluded = new Set(['node_modules', 'vendor', 'dist', 'build', 'release', 'coverage', 'graphify-out'])
const editorLimit = 512 * 1024
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const writes = new Map()

function visible(name) {
  return !name.startsWith('.') && !excluded.has(name.toLowerCase())
}

function markdown(name) {
  return /\.(md|markdown)$/i.test(name)
}

async function walk(root, { docs = false, depth = 5, limit = 350 } = {}) {
  let count = 0
  let scanned = 0
  let truncated = false

  async function visit(folder, prefix, level) {
    const entries = await fs.readdir(folder, { withFileTypes: true })
    entries.sort((left, right) => Number(right.isDirectory()) - Number(left.isDirectory()) ||
      left.name.localeCompare(right.name))
    const results = []
    for (const entry of entries) {
      if (!visible(entry.name) || (!entry.isDirectory() && !entry.isFile())) continue
      if (count >= limit || scanned >= 2500) {
        truncated = true
        break
      }
      scanned++
      const relative = prefix + entry.name
      if (entry.isDirectory()) {
        if (level === depth) {
          truncated = true
          if (!docs) {
            count++
            results.push({ name: entry.name, path: relative, kind: 'directory', limited: true })
          }
          continue
        }
        if (!docs) count++
        const children = await visit(path.join(folder, entry.name), relative + '/', level + 1)
        if (docs) results.push(...children)
        else results.push({ name: entry.name, path: relative, kind: 'directory', children })
      } else if (!docs || markdown(entry.name)) {
        count++
        results.push({ name: entry.name, path: relative, kind: 'file' })
      }
    }
    return results
  }

  return { entries: await visit(await fs.realpath(root), '', 0), truncated }
}

async function locate(root, relative) {
  if (typeof relative !== 'string' || relative.length > 2048 || relative.includes('\\') || relative.includes(':') ||
      relative.includes('\0') || !markdown(relative)) throw new Error('Select a Markdown file from Documents.')
  const parts = relative.split('/')
  if (parts.some((part) => !part || !visible(part))) throw new Error('Select a Markdown file from Documents.')
  let location = await fs.realpath(root)
  for (const part of parts.slice(0, -1)) {
    location = path.join(location, part)
    if (!(await fs.lstat(location)).isDirectory()) throw new Error('Use a regular workspace folder.')
  }
  return path.join(location, parts.at(-1))
}

function assertDocument(info) {
  if (!info.isFile() || info.nlink !== 1 || info.size > editorLimit) {
    throw new Error('Documents must be regular Markdown files up to 512 KB.')
  }
}

function revision(info, buffer) {
  return createHash('sha256').update(`${info.dev}:${info.ino}:${info.ctimeMs}:`).update(buffer).digest('hex')
}

async function readDocument(root, relative) {
  const location = await locate(root, relative)
  const original = await fs.lstat(location)
  assertDocument(original)
  const handle = await fs.open(location, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const opened = await handle.stat()
    assertDocument(opened)
    const buffer = Buffer.alloc(editorLimit + 1)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    const after = await fs.lstat(location)
    assertDocument(after)
    if (original.dev !== opened.dev || original.ino !== opened.ino || opened.dev !== after.dev ||
        opened.ino !== after.ino || opened.ctimeMs !== after.ctimeMs || after.size !== bytesRead) {
      throw new Error('The document changed while opening. Reload it to continue.')
    }
    const bytes = buffer.subarray(0, bytesRead)
    let content
    try {
      content = decoder.decode(bytes)
      if (content.includes('\0')) throw new Error()
    } catch {
      throw new Error('Documents must contain UTF-8 text.')
    }
    return { content, revision: revision(after, bytes) }
  } finally {
    await handle.close()
  }
}

async function saveDocument(root, relative, content, expected) {
  if (typeof content !== 'string' || !content.isWellFormed() || content.includes('\0') ||
      Buffer.byteLength(content) > editorLimit || typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) {
    throw new Error('Reload this document and provide up to 512 KB of UTF-8 text.')
  }
  const location = await locate(root, relative)
  const previous = writes.get(location) ?? Promise.resolve()
  const update = previous.catch(() => {}).then(async () => {
    async function assertRevision() {
      if (await locate(root, relative) !== location || (await readDocument(root, relative)).revision !== expected) {
        throw new Error('This document changed on disk. Reload it before saving.')
      }
    }
    await assertRevision()
    const mode = (await fs.stat(location)).mode & 0o777
    const temporary = path.join(path.dirname(location), `.boetheos-${randomUUID()}.tmp`)
    const bytes = Buffer.from(content)
    try {
      await fs.writeFile(temporary, bytes, { flag: 'wx', mode })
      await assertRevision()
      await fs.rename(temporary, location)
      return { revision: revision(await fs.lstat(location), bytes) }
    } finally {
      await fs.rm(temporary, { force: true })
    }
  })
  writes.set(location, update)
  try {
    return await update
  } finally {
    if (writes.get(location) === update) writes.delete(location)
  }
}

module.exports = { walk, readDocument, saveDocument }
