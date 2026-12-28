const assert = require('node:assert/strict')
const { get } = require('node:http')
const { test } = require('node:test')
const vm = require('node:vm')
const { createLivePage } = require('../live-page.cjs')

const options = { origin: 'http://127.0.0.1:3000', entry: '/login', reserved: () => false }

async function fixture(t, overrides) {
  const page = await createLivePage({ ...options, ...overrides })
  t.after(page.close)
  const { host, pathname, origin } = new URL(page.url)
  const headers = { 'X-Boetheos-Live': pathname.slice(1), Origin: origin, 'Sec-Fetch-Site': 'same-origin' }
  return { ...page, host, pathname, origin, headers }
}

test('only canonical loopback services and plain local paths can be opened', async () => {
  for (const origin of ['https://127.0.0.1:3000', 'http://127.0.0.1:0', 'http://[::1]:65536',
    'http://127.0.0.1:3000@outside.test', 'http://outside.test:3000', 'http://127.0.0.1:3000/']) {
    await assert.rejects(createLivePage({ ...options, origin }), /valid entry path/)
  }
  for (const entry of ['//outside.test', 'https://outside.test', '/\\outside.test', '/../', '/%2F',
    '/x?token=secret', '/x#id', '/a" onclick="', '/\n', '/'.repeat(1025)]) {
    await assert.rejects(createLivePage({ ...options, entry }), /valid entry path/)
  }
})

test('skips reserved ports, bounds retries and serves a locked-down IPv6 target', async (t) => {
  let attempts = 0
  const origin = 'http://[::1]:8080'
  const page = await fixture(t, { origin, reserved: () => ++attempts === 1 })
  assert.equal(attempts, 2)
  assert.equal(page.host, `127.0.0.1:${page.port}`)
  assert.ok(/^\/[0-9a-f]{64}$/.test(page.pathname))
  const response = await fetch(page.url)
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.ok(!html.includes(page.pathname.slice(1)))
  assert.ok(html.includes(`href="${origin}/login" target="_blank" rel="noopener noreferrer"`))
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin')
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
  const csp = response.headers.get('content-security-policy')
  const nonce = html.match(/<script nonce="([^"]+)"/)[1]
  for (const rule of ["default-src 'none'", "frame-ancestors 'none'", "connect-src 'self'",
    `frame-src ${origin}`, `script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`]) {
    assert.ok(csp.split('; ').includes(rule))
  }
  attempts = 0
  await assert.rejects(createLivePage({ ...options, reserved: () => ++attempts }), /reserve/)
  assert.equal(attempts, 10)
})

test('neither route accepts cross-origin requests, other hosts, extra paths or writes', async (t) => {
  const { url, origin, headers } = await fixture(t)
  const events = `${origin}/events`
  for (const [path, request] of [
    [origin], [url + '?url=http://outside.test'], [events], [events + '?x', { headers }],
    [events, { headers: { ...headers, 'X-Boetheos-Live': 'invalid' } }],
    ...[url, events].flatMap((path) => [
      [path, { headers: { ...headers, Origin: 'null' } }],
      [path, { headers: { ...headers, Origin: options.origin } }],
      [path, { headers: { ...headers, 'Sec-Fetch-Site': 'same-site' } }],
      [path, { headers, method: 'POST' }], [path, { headers, method: 'OPTIONS' }],
    ]),
  ]) {
    const response = await fetch(path, request)
    assert.equal(response.status, 404)
    assert.equal(response.headers.get('access-control-allow-origin'), null)
    assert.equal(await response.text(), '')
  }
  for (const path of [url, events]) {
    const status = await new Promise((resolve, reject) => {
      get(path, { headers: { ...headers, Host: 'outside.test' } }, (response) => {
        response.resume()
        resolve(response.statusCode)
      }).on('error', reject)
    })
    assert.equal(status, 404)
  }
})

test('SSE sends current state only, ignores stale runs, and revokes all streams on close',
  { timeout: 5000 }, async (t) => {
    const page = await fixture(t)
    async function open() {
      const response = await fetch(`${page.origin}/events`, { headers: page.headers })
      assert.match(response.headers.get('content-type'), /^text\/event-stream/)
      assert.equal(response.headers.get('access-control-allow-origin'), null)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      return async () => (await reader.read()).value
    }
    const first = await open()
    assert.match(await first(), /"state":"waiting"/)
    page.update({ state: 'switching', generation: 2, message: 'Changing\n\ndata: injected', url: 'ignored' })
    assert.equal(await first(), 'data: {"state":"switching","message":"Changing\\n\\ndata: injected","generation":2}\n\n')
    page.update({ state: 'failed', generation: 1 })
    page.update({ state: 'unknown', generation: 3 })
    page.update({ state: 'ready', generation: 2 })
    const second = await open()
    const latest = await second()
    assert.match(latest, /^data: \{"state":"ready".*"generation":2\}\n\n$/)
    assert.equal(await first(), latest)
    await Promise.all([page.close(), page.close()])
    for (const read of [first, second]) {
      assert.equal(await read(), 'event: close\ndata: {}\n\n')
      assert.equal(await read(), undefined)
    }
    await assert.rejects(fetch(page.url))
  })

test('browser reconciles reconnects without reloading, detaches on switch and offers manual refresh', async (t) => {
  const page = await fixture(t)
  const html = await (await fetch(page.url)).text()
  const site = options.origin + options.entry
  const elements = { '#status': {}, '#message': {}, button: {}, a: { href: site } }
  const frames = []
  const view = elements.main = { replaceChildren(frame) { this.frame = frame } }
  let reconnect, stream
  const document = {
    querySelector(selector) { return elements[selector] },
    createElement(tag) {
      assert.equal(tag, 'iframe')
      const frame = {}
      frames.push(frame)
      return frame
    },
  }
  vm.runInNewContext(html.match(/<script nonce="[^"]+">([^]+?)<\/script>/)[1], {
    document, location: new URL(page.url), TextDecoderStream,
    setTimeout(fn) { reconnect = fn },
    fetch(path, request) {
      assert.equal(path, '/events')
      assert.ok(request.headers['X-Boetheos-Live'] === page.pathname.slice(1))
      assert.equal(request.credentials, 'omit')
      return new Response(new ReadableStream({ start(controller) { stream = controller } }),
        { headers: { 'Content-Type': 'text/event-stream' } })
    },
  })
  async function show(state, generation) {
    stream.enqueue(Buffer.from('data: '))
    stream.enqueue(Buffer.from(JSON.stringify({ state, generation, message: '' }) + '\n\n'))
    await new Promise(setImmediate)
  }
  await show('ready', 1)
  assert.equal(view.frame.src, site)
  assert.equal(view.frame.referrerPolicy, 'no-referrer')
  assert.doesNotMatch(view.frame.sandbox, /allow-top-navigation/)
  stream.close()
  await new Promise(setImmediate)
  assert.ok(view.hidden)
  reconnect()
  await show('ready', 1)
  assert.equal(view.frame, frames[0])
  assert.equal(view.hidden, false)
  await show('switching', 2)
  frames[0].onload()
  assert.equal(elements['#status'].textContent, 'Switching branches')
  assert.equal(view.frame, undefined)
  await show('waiting', 2)
  await show('ready', 1)
  assert.ok(view.hidden)
  await show('ready', 2)
  await show('ready', 2)
  assert.equal(frames.length, 2)
  assert.equal(view.frame.src, site)
  elements.button.onclick()
  assert.equal(frames.length, 3)
  assert.equal(view.frame.src, site)
  for (const state of ['blocked', 'failed', 'stopped']) {
    await show(state, 3)
    assert.ok(view.hidden && elements.button.disabled)
    assert.equal(view.frame, undefined)
  }
  stream.enqueue(Buffer.from('event: close\ndata: {}\n\n'))
  stream.close()
  await new Promise(setImmediate)
  assert.equal(elements['#status'].textContent, 'Live page closed')
})
