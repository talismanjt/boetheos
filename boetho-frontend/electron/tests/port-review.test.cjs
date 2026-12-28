const assert = require('node:assert/strict')
const { test } = require('node:test')
const { checkPorts, nearbyPorts, portStatus, scanCommand, selectAvailable, validPort } = require('../../src/port-review.ts')

test('only generated scanner commands can change ports and Vite retains strict binding', () => {
  for (const [portKind, command] of [
    ['next', 'npm run dev -- --port 3000'],
    ['next', 'yarn run start --port 3000'],
    ['vite', 'pnpm run dev --port 3000 --strictPort'],
    ['vite', 'bun run dev --port 3000 --strictPort'],
    ['laravel', 'php artisan serve --host=127.0.0.1 --port=3000'],
    ['reverb', 'php artisan reverb:start --host=127.0.0.1 --port=3000'],
  ]) {
    const row = { portKind, command, port: 3000 }
    assert.equal(scanCommand(row, 3456), command.replace('3000', '3456'))
    assert.equal(scanCommand({ ...row, portKind: 'fixed' }, 3456), undefined)
    assert.equal(scanCommand({ ...row, portKind: undefined }, 3456), undefined)
    assert.equal(scanCommand({ ...row, nextPortSource: 'script' }, 3456), undefined)
    assert.equal(scanCommand({ ...row, port: 3001 }, 3456), undefined)
    assert.equal(scanCommand({ ...row, command: command + ' && echo done' }, 3456), undefined)
    assert.equal(scanCommand(row, 65536), undefined)
  }
  assert.equal(scanCommand({ portKind: 'vite', port: 3000, command: 'npm run dev -- --port 3000' }, 3456), undefined)
  assert.equal(scanCommand({ portKind: 'next', port: 3000, command: 'custom --port 3000' }, 3456), undefined)
})

test('checked alternatives include the typed port and original default even at the edges', () => {
  for (const port of [1, 65534, 65535]) {
    const ports = nearbyPorts(port, 3000, 50000)
    assert.deepEqual(ports.slice(0, 3), [50000, port, 3000])
    assert.equal(ports.length, new Set(ports).size)
    assert.ok(ports.every(validPort))
    assert.ok(ports.length <= 12)
  }
  for (const value of ['', 0, NaN, Infinity, 1.2, -1, null, 65536]) assert.equal(validPort(value), false)
  assert.equal(portStatus({ state: 'assigned', owner: 'Demo · Web' }), 'Assigned: Demo · Web')
})

test('large reviews are sequential, deduplicated, cancellable, and fail closed', async () => {
  const controller = new AbortController()
  const ports = Array.from({ length: 50 }, (_, index) => 3000 + index)
  let active = false
  let calls = 0
  const result = await checkPorts(async (root, batch, selected, excludeId) => {
    assert.equal(active, false)
    active = true
    await Promise.resolve()
    assert.equal(root, '/fixture')
    assert.equal(excludeId, 42)
    assert.deepEqual(selected, [4000])
    assert.deepEqual(batch, ports.slice(calls * 12, calls * 12 + 12))
    active = false
    calls++
    if (calls === 2) throw new Error('review unavailable')
    if (calls === 3) controller.abort()
    return [{ port: batch[0], state: 'free' }]
  }, '/fixture', [NaN, 3000, ...ports], [4000], 42, controller.signal)
  assert.equal(calls, 3)
  assert.equal(result.get(3000).state, 'free')
  assert.equal(result.get(3001).state, 'unknown')
  assert.equal(result.get(3012).state, 'unknown')
  assert.equal(result.has(3036), false)
})

test('bulk selection never takes a duplicate, saved, busy, reserved, unknown, or unchecked port', () => {
  const choices = new Map(['free', 'busy', 'assigned', 'reserved', 'unknown', 'selected']
    .map((state, index) => [3000 + index, { port: 3000 + index, state }]))
  const rows = [3000, 3000, 3001, 3002, 3003, 3004, 3005, 3006, null].map(port => ({ port, saved: false }))
  rows.push({ port: null, saved: true }, { port: null, conflict: 'blocked' })
  assert.deepEqual([...selectAvailable(rows, choices)], [0, 8])
  assert.deepEqual([...selectAvailable(rows, choices, new Set([1]))], [1, 8])
  assert.equal(selectAvailable(Array(2100).fill({ port: null }), choices).size, 2000)
})
