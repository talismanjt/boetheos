const assert = require('node:assert/strict')
const { mkdtemp, rm, writeFile } = require('node:fs/promises')
const { createServer } = require('node:net')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { getLogs, getStatus, start, stopAll } = require('../processes.cjs')

test('concurrent starts only let one application claim a configured port', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'boetho-runner-'))
  const listener = createServer()
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))

  await writeFile(path.join(root, 'keep-alive.cjs'), 'setInterval(() => {}, 1000)')
  const command = `"${process.execPath}" keep-alive.cjs`
  try {
    await Promise.all([
      start({ id: 1, path: root, command, port }, root),
      start({ id: 2, path: root, command, port }, root),
    ])
    assert.equal(getStatus()[1].status, 'starting')
    assert.equal(getStatus()[2].status, 'conflict')
    assert.match(getLogs(2)[0].message, /reserved/)
    assert.equal(getLogs(2).length, 1)
  } finally {
    await stopAll()
    await rm(root, { recursive: true, force: true })
  }
})
