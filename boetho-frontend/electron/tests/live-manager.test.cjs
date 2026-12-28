const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const http = require('node:http')
const { createLiveManager, checkHttp, localPath } = require('../live-manager.cjs')

async function fixture(t, respond) {
  const server = http.createServer(respond)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); server.closeAllConnections() })
  return server.address().port
}

test('entry paths and HTTP checks stay local and respect embedding restrictions', async t => {
  for (const path of ['https://example.invalid', '//example.invalid', '/a/../b', '/a?key=1', '/%2f', '/\\bad']) {
    assert.throws(() => localPath(path))
  }
  const port = await fixture(t, (request, response) => {
    assert.equal(request.headers.cookie, undefined)
    assert.equal(request.headers.authorization, undefined)
    if (request.url === '/start') return response.writeHead(302, { location: '/login' }).end()
    if (request.url === '/bad') return response.writeHead(302, { location: 'https://example.invalid' }).end()
    if (request.url === '/frame') response.setHeader('X-Frame-Options', 'SAMEORIGIN')
    if (request.url === '/policy') response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'")
    if (request.url === '/busy') response.statusCode = 503
    response.end()
  })
  const check = entry => checkHttp(`http://127.0.0.1:${port}`, entry, AbortSignal.timeout(3000))
  assert.equal(await check('/start'), 'ready')
  assert.equal(await check('/bad'), 'redirect')
  assert.equal(await check('/frame'), 'blocked')
  assert.equal(await check('/policy'), 'blocked')
  assert.equal(await check('/busy'), 'waiting')
})

test('only linked services refresh a page; a stale health result cannot reveal the old site', { timeout: 10000 }, async t => {
  const waiting = Promise.withResolvers()
  let first = true
  const port = await fixture(t, (_, res) => res.end())
  const api = await fixture(t, (req, res) => {
    assert.equal(req.url, '/up')
    if (first) {
      first = false
      waiting.resolve(res)
    } else res.end()
  })
  const runs = new Map([[1, { port, generation: 1, status: 'running' }], [2, { port: api, generation: 2, status: 'running' }]])
  let url
  const manager = createLiveManager({ getRun: id => runs.get(id), open: address => { url = new URL(address) },
    reserved: () => false, owns: async () => true })
  t.after(() => manager.close())
  await manager.open({ id: 1, entry: '/', dependencies: [2], health: { 2: '/up' } })
  const old = await waiting.promise
  assert.equal(manager.reserved(Number(url.port)), true)
  assert.deepEqual(manager.pageIds([2]), [1])
  assert.deepEqual(manager.pageIds([3]), [])
  const stream = await fetch(new URL('/events', url), { headers: { 'X-Boetheos-Live': url.pathname.slice(1) } })
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader()
  const state = async () => {
    const { value } = await reader.read()
    return JSON.parse(value.trim().split('\n\n').at(-1).slice(6)).state
  }
  assert.equal(await state(), 'waiting')
  manager.switching([2])
  assert.equal(await state(), 'switching')
  runs.set(2, { port: api, generation: 3, status: 'running' })
  old.end()
  manager.refresh([2])
  let next = await state()
  if (next === 'waiting') next = await state()
  assert.equal(next, 'ready')
  runs.delete(2)
  manager.refresh([2])
  assert.equal(await state(), 'failed')
  manager.remove([2])
  assert.equal(manager.reserved(Number(url.port)), false)
  await reader.cancel()
})

test('an unverified listener never opens a tab', async t => {
  const port = await fixture(t, (_, res) => res.end())
  const manager = createLiveManager({ getRun: () => ({ port, status: 'running', generation: 1 }),
    owns: async () => false, open: () => assert.fail('opened'), timeout: 50 })
  t.after(() => manager.close())
  await assert.rejects(manager.open({ id: 1, entry: '/', dependencies: [] }), /Could not verify/)
})

test('losing ownership after readiness detaches the site even if the launcher is still running', { timeout: 10000 }, async t => {
  const port = await fixture(t, (_, res) => res.end())
  let owned = true
  let address
  const manager = createLiveManager({ getRun: () => ({ port, generation: 1, status: 'running' }),
    owns: async () => owned, reserved: () => false, open: url => { address = new URL(url) } })
  t.after(() => manager.close())
  await manager.open({ id: 1, entry: '/', dependencies: [] })
  const stream = await fetch(new URL('/events', address), { headers: { 'X-Boetheos-Live': address.pathname.slice(1) } })
  for await (const text of stream.body.pipeThrough(new TextDecoderStream())) {
    if (text.includes('"state":"ready"')) owned = false
    if (text.includes('"state":"failed"')) break
  }
  assert.equal(owned, false)
  assert.match(manager.issue(1), /listener changed/)
})
