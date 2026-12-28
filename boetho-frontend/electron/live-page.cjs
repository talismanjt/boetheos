const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const { createServer } = require('node:http')

const states = new Set(['switching', 'waiting', 'ready', 'blocked', 'failed', 'stopped'])

// Runs only in the regular browser. Neither the frame nor the stream can choose a URL.
function followService() {
  const status = document.querySelector('#status')
  const message = document.querySelector('#message')
  const view = document.querySelector('main')
  const refresh = document.querySelector('button')
  const direct = document.querySelector('a')
  const labels = {
    switching: 'Switching branches',
    waiting: 'Waiting for services',
    ready: 'Loading page',
    blocked: 'Embedding blocked',
    failed: 'Site unavailable',
    stopped: 'Service stopped',
  }
  let generation = -1
  let frame

  function load() {
    status.textContent = labels.ready
    const next = document.createElement('iframe')
    next.title = 'Development site'
    next.sandbox = 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads'
    next.referrerPolicy = 'no-referrer'
    next.src = direct.href
    // A load event also fires on embedding failures. Never claim the page succeeded.
    next.onload = () => {
      if (frame === next && !view.hidden) status.textContent = 'Live page'
    }
    frame = next
    view.replaceChildren(next)
  }
  refresh.onclick = load

  function show(snapshot) {
    const { state, message: detail, generation: run } = snapshot
    if (run < generation) return
    const ready = state === 'ready'
    view.hidden = refresh.disabled = !ready
    message.textContent = detail === labels[state] || detail === labels[state] + '…' ? '' : detail
    if (state === 'blocked' && !detail) message.textContent = 'Open the site directly and refresh it manually.'
    if (!ready) {
      view.replaceChildren()
      frame = null
      status.textContent = labels[state]
    } else if (!frame || run !== generation) {
      load()
    } else {
      status.textContent = 'Live page'
    }
    generation = run
  }

  function closed() {
    view.replaceChildren()
    view.hidden = refresh.disabled = true
    status.textContent = 'Live page closed'
    message.textContent = 'Open a new live page in Boetheos.'
  }

  // EventSource cannot set a private header. Keep the capability out of reconnect
  // URLs and cookies (shared across localhost ports). Only single-line data events.
  async function connect() {
    try {
      const response = await fetch('/events', {
        headers: { Accept: 'text/event-stream', 'X-Boetheos-Live': location.pathname.slice(1) },
        mode: 'same-origin', credentials: 'omit', redirect: 'error',
      })
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
        return closed()
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        const events = (pending + value).split('\n\n')
        pending = events.pop()
        for (const event of events) {
          if (event.startsWith('event: close\n')) return closed()
          if (event.startsWith('data: ')) show(JSON.parse(event.slice(6)))
        }
      }
    } catch {
      // A disconnect is not a new generation. Reconcile before revealing the frame.
    }
    view.hidden = refresh.disabled = true
    status.textContent = 'Reconnecting to Boetheos'
    message.textContent = ''
    setTimeout(connect, 2500)
  }
  connect()
}

function page(target, nonce) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Live page · Boetheos</title>
<style nonce="${nonce}">
  :root { color-scheme: light dark; --accent: light-dark(#6d28d9,#c4b5fd) }
  body { margin: 0; height: 100dvh; display: flex; flex-direction: column;
    font: 14px/1.5 Roboto, system-ui, sans-serif; color: light-dark(#18181b,#fafafa);
    background: light-dark(#fafafa,#09090b) }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 12px;
    background: light-dark(white,#18181b); border-bottom: 1px solid light-dark(#e4e4e7,#3f3f46);
    max-height: 50dvh; overflow: auto; overflow-wrap: anywhere }
  #detail { flex: 1 1 16rem; min-width: 0 }
  code { margin-left: 4px; font: 13px "JetBrains Mono", monospace }
  #message:not(:empty) { display: block; color: light-dark(#52525b,#d4d4d8) }
  a, button { font: inherit; color: var(--accent); padding: 6px 8px; border-radius: 5px;
    cursor: pointer; text-underline-offset: 3px }
  button { background: none; border: 1px solid currentColor }
  button:disabled { color: light-dark(#71717a,#a1a1aa); cursor: default }
  a:hover, button:enabled:hover { background: light-dark(#ede9fe,#3b2860) }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
  main { flex: 1; min-height: 0 }
  iframe { display: block; width: 100%; height: 100%; border: none }
</style></head>
<body><header>
  <div id="detail" role="status" aria-atomic="true"><strong id="status">Connecting to Boetheos</strong>
    <code>${target.slice('http://'.length)}</code>
    <span id="message"></span></div>
  <button disabled>Refresh page</button>
  <a href="${target}" target="_blank" rel="noopener noreferrer">Open directly</a>
</header><main hidden></main>
<script nonce="${nonce}">(${followService.toString()})()</script></body></html>`
}

async function createLivePage({ origin, entry, reserved }) {
  const portMatch = typeof origin === 'string' && /^http:\/\/(?:127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})$/.exec(origin)
  if (!portMatch || Number(portMatch[1]) > 65535 || typeof entry !== 'string' || entry.length > 512 ||
      !/^\/(?!\/)[\w./~-]*$/.test(entry) || new URL(entry, origin).pathname !== entry) {
    throw new Error('Choose a local service and a valid entry path.')
  }
  const capability = randomBytes(32).toString('hex')
  const streams = new Set()
  let current = { state: 'waiting', generation: 0, message: '' }
  let host
  let closing

  function send(response) {
    if (!response.write(`data: ${JSON.stringify(current)}\n\n`)) response.destroy()
  }

  const server = createServer((request, response) => {
    const headers = request.headersDistinct
    const site = request.headers['sec-fetch-site']
    const events = request.url === '/events'
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    response.setHeader('X-Frame-Options', 'DENY')
    if (!host || closing || request.method !== 'GET' ||
        headers.host?.length !== 1 || headers.host[0] !== host ||
        (headers.origin && (headers.origin.length !== 1 || headers.origin[0] !== `http://${host}`)) ||
        (site && site !== 'same-origin' && (events || site !== 'none')) ||
        (events ? request.headers['x-boetheos-live'] !== capability : request.url !== `/${capability}`)) {
      return response.writeHead(404).end()
    }
    if (events) {
      response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
      streams.add(response)
      response.once('close', () => streams.delete(response))
      send(response)
      return
    }
    const nonce = randomBytes(18).toString('base64')
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Content-Security-Policy': `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; ` +
        `script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-src ${origin}`,
    })
    response.end(page(origin + entry, nonce))
  })

  function close() {
    if (!closing) {
      for (const response of streams) response.end('event: close\ndata: {}\n\n')
      streams.clear()
      closing = new Promise((resolve) => server.close(resolve))
      server.closeAllConnections()
    }
    return closing
  }

  function update({ state, message = '', generation }) {
    if (closing || !states.has(state) || typeof message !== 'string' ||
        !Number.isSafeInteger(generation) || generation < current.generation) return
    current = { state, message: message.slice(0, 512), generation }
    for (const response of streams) send(response)
  }

  for (let attempt = 0; attempt < 10; attempt++) {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address()
    try {
      if (port !== Number(portMatch[1]) && !reserved(port)) {
        host = `127.0.0.1:${port}`
        return { url: `http://${host}/${capability}`, port, update, close }
      }
    } finally {
      if (!host) await new Promise((resolve) => server.close(resolve))
    }
  }
  throw new Error('Could not reserve a live page port.')
}

module.exports = { createLivePage }
