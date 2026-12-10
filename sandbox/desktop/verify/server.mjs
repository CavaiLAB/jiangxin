// 本机 Docker 验证页。浏览器只连本站，noVNC 的文件和画面都来自桌面容器。
import { readFile } from 'node:fs/promises'
import { timingSafeEqual } from 'node:crypto'
import { createServer, get } from 'node:http'
import { connect } from 'node:net'
import { pathToFileURL } from 'node:url'

const pages = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/desktop.css', ['desktop.css', 'text/css; charset=utf-8']],
  ['/desktop.js', ['desktop.js', 'text/javascript; charset=utf-8']],
])

const loopbackHost = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/
const hexToken = /^[a-f0-9]{64}$/

export function createVerifyServer({
  upstreamHost = '127.0.0.1',
  upstreamPort = 6080,
  passwordFile = '/run/jx-vnc/passwords',
  viewerTokenFile,
} = {}) {
  async function viewerOrigin(request) {
    if (!viewerTokenFile) {
      const host = request.headers.host
      return loopbackHost.test(host ?? '') ? `http://${host}` : undefined
    }

    // 只有持有当前实例口令的本机代理能指定浏览器看到的地址。
    const token = request.headers['x-jx-viewer-token']
    const host = request.headers['x-jx-viewer-host']
    if (!hexToken.test(token ?? '') || !loopbackHost.test(host ?? '')) return
    const expected = (await readFile(viewerTokenFile, 'utf8').catch(() => '')).trim()
    if (hexToken.test(expected) && timingSafeEqual(Buffer.from(expected), Buffer.from(token))) {
      return `http://${host}`
    }
  }

  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    const path = request.url
    if (viewerTokenFile && request.method === 'GET' && path === '/health') {
      // noVNC 在 XFCE 面板和 x11vnc 都就绪后才开始监听。
      const check = get({ hostname: upstreamHost, port: upstreamPort, path: '/core/rfb.js', timeout: 1000 }, upstream => {
        upstream.resume()
        response.writeHead(upstream.statusCode === 200 ? 200 : 503).end()
      })
      check.on('timeout', () => check.destroy())
      check.on('error', () => response.writeHead(503).end())
      return
    }

    const origin = await viewerOrigin(request)
    if (!origin) {
      response.writeHead(403).end()
      return
    }

    if (path === '/api/view' || path === '/api/takeover') {
      if (request.method !== 'POST') {
        response.writeHead(405, { Allow: 'POST' }).end()
        return
      }
      if (request.headers.origin !== origin) {
        response.writeHead(403).end()
        return
      }
      try {
        // 按请求读取，桌面重启换口令后无需重启验证页。
        const pair = await readFile(passwordFile, 'utf8')
        const [control, view] = pair.split('\n')
        if (!control || !view || control.slice(0, 8) === view.slice(0, 8)) {
          throw new Error('桌面口令尚未就绪')
        }
        response.writeHead(200, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ password: path === '/api/takeover' ? control : view }))
      } catch {
        response.writeHead(503).end()
      }
      return
    }

    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end()
      return
    }
    if (pages.has(path)) {
      const [file, mime] = pages.get(path)
      try {
        const body = await readFile(new URL(file, import.meta.url))
        response.setHeader('Content-Security-Policy', [
          "default-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
          `connect-src 'self' ws://${new URL(origin).host}`, "frame-ancestors 'none'", "base-uri 'none'",
        ].join('; '))
        response.writeHead(200, { 'Content-Type': mime }).end(body)
      } catch {
        response.writeHead(500).end()
      }
      return
    }

    // noVNC 的 ES 模块只依赖包内的 core 和 vendor，不转发浏览器的凭据或任意 URL。
    if (/^\/novnc\/(core|vendor)\/[\w./-]+\.js$/.test(path) && !path.includes('..')) {
      const proxy = get({ hostname: upstreamHost, port: upstreamPort, path: path.slice('/novnc'.length) }, upstream => {
        response.writeHead(upstream.statusCode, { 'Content-Type': 'text/javascript; charset=utf-8' })
        upstream.on('error', () => response.destroy())
        upstream.pipe(response)
      })
      proxy.on('error', () => {
        if (!response.headersSent) response.writeHead(502).end()
        else response.destroy()
      })
      response.on('close', () => proxy.destroy())
      return
    }
    response.writeHead(404).end()
  })

  server.on('upgrade', async (request, browser, head) => {
    browser.on('error', () => browser.destroy())
    const origin = await viewerOrigin(request)
    if (!origin || request.headers.origin !== origin || request.method !== 'GET' || request.url !== '/websockify'
      || request.headers.upgrade?.toLowerCase() !== 'websocket' || !request.headers['sec-websocket-key']) {
      browser.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }

    const desktop = connect(upstreamPort, upstreamHost, () => {
      const headers = [
        'GET /websockify HTTP/1.1', `Host: ${upstreamHost}:${upstreamPort}`,
        'Connection: Upgrade', 'Upgrade: websocket',
        `Sec-WebSocket-Version: ${request.headers['sec-websocket-version']}`,
        `Sec-WebSocket-Key: ${request.headers['sec-websocket-key']}`,
      ]
      if (request.headers['sec-websocket-protocol']) {
        headers.push(`Sec-WebSocket-Protocol: ${request.headers['sec-websocket-protocol']}`)
      }
      desktop.write(headers.join('\r\n') + '\r\n\r\n')
      if (head.length) desktop.write(head)
      browser.pipe(desktop).pipe(browser)
    })
    browser.on('error', () => desktop.destroy())
    desktop.on('error', () => browser.destroy())
    browser.on('close', () => desktop.destroy())
    desktop.on('close', () => browser.destroy())
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createVerifyServer({
    upstreamHost: process.env.NOVNC_HOST,
    viewerTokenFile: process.env.JX_VIEWER_TOKEN_FILE,
  }).listen(6081, '0.0.0.0')
}
