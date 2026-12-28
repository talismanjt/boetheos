const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { mkdir, mkdtemp, rm, writeFile } = require('node:fs/promises')
const { createServer } = require('node:net')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { promisify } = require('node:util')
const { getLogs, getStatus, start, stopAll } = require('../processes.cjs')

test('a failed desktop login probe leaves pnpm available and the next start retries the shell', {
  skip: process.platform !== 'darwin',
}, async (t) => {
  const home = await mkdtemp(path.join(tmpdir(), 'boetho path-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const shell = path.join(home, 'shell')
  await writeFile(shell, `#!/bin/sh
if [ "$1" = -lic ]; then
  if [ ! -e "$HOME/probed" ]; then
    touch "$HOME/probed"
    exit 13
  fi
  printf 'BOETHO_PATH=%s\\n' "$HOME/custom:$PATH"
  exit 0
fi
exec /bin/sh "$@"
`, { mode: 0o700 })
  for (const dir of ['Library/pnpm', 'custom']) {
    const bin = path.join(home, dir)
    await mkdir(bin, { recursive: true })
    await writeFile(path.join(bin, 'boetho-test-pnpm'), `#!/bin/sh\necho "${dir}"\n`, { mode: 0o700 })
  }
  // A fresh main process starts with the same minimal PATH as a Finder launch.
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', `
    const { start, getStatus, getLogs } = require(process.argv[1])
    const root = process.env.HOME
    async function run(id) {
      await start({ id, path: root, command: 'boetho-test-pnpm --version', port: null }, root)
      while (['starting', 'running'].includes(getStatus()[id].status)) {
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      console.log(getLogs(id).find(line => line.stream === 'stdout')?.message)
    }
    run(1).then(() => run(2))
  `, require.resolve('../processes.cjs')], {
    env: { HOME: home, SHELL: shell, PATH: '/usr/bin:/bin' }, timeout: 12000,
  })
  assert.deepEqual(stdout.trim().split('\n'), ['Library/pnpm', 'custom'])
})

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
