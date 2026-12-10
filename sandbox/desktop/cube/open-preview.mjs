import { readFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'

const [configPath, port = '55110', mode] = process.argv.slice(2)
if (!configPath || (mode && mode !== '--dsh')) {
  console.error('用法：node cube/open-preview.mjs <接入配置> [本机端口] [--dsh]')
  process.exit(1)
}
const { sandboxHost, proxyPort, trafficToken, viewerToken } = JSON.parse(await readFile(configPath, 'utf8'))
const localHost = `127.0.0.1:${port}`

function proxy(incoming) {
  const headers = {
    ...incoming.headers,
    host: sandboxHost,
    'cube-traffic-access-token': trafficToken,
    'x-jx-viewer-host': localHost,
    'x-jx-viewer-token': viewerToken,
  }
  delete headers.cookie
  delete headers.authorization
  return request({
    hostname: '127.0.0.1', port: proxyPort, path: incoming.url, method: incoming.method, headers,
  })
}

const server = createServer((incoming, outgoing) => {
  if (incoming.headers.host !== localHost) {
    outgoing.writeHead(403).end()
    return
  }
  const upstream = proxy(incoming)
  upstream.on('response', remote => {
    const policy = remote.headers['content-security-policy']
    if (mode === '--dsh' && incoming.url === '/' && typeof policy === 'string') {
      // 只在专用入口允许 DSH 桌面外壳嵌入，保留其他 CSP 指令。
      remote.headers['content-security-policy'] = policy.replace(
        /(^|;\s*)frame-ancestors\s+'none'(?=;|$)/,
        '$1frame-ancestors dsh-app://app',
      )
    }
    outgoing.writeHead(remote.statusCode, remote.headers)
    remote.pipe(outgoing)
  })
  upstream.on('error', () => {
    if (outgoing.headersSent) outgoing.destroy()
    else outgoing.writeHead(502).end()
  })
  outgoing.on('close', () => upstream.destroy())
  incoming.pipe(upstream)
})

server.on('upgrade', (incoming, browser, head) => {
  browser.on('error', () => browser.destroy())
  if (incoming.headers.host !== localHost || incoming.headers.origin !== `http://${localHost}`) {
    browser.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  const upstream = proxy(incoming)
  upstream.on('upgrade', (response, remote, pending) => {
    const headers = response.rawHeaders
    const lines = [`HTTP/1.1 ${response.statusCode} ${response.statusMessage}`]
    for (let index = 0; index < headers.length; index += 2) {
      lines.push(`${headers[index]}: ${headers[index + 1]}`)
    }
    browser.write(lines.join('\r\n') + '\r\n\r\n')
    if (pending.length) browser.write(pending)
    if (head.length) remote.write(head)
    remote.on('error', () => browser.destroy())
    browser.on('close', () => remote.destroy())
    remote.on('close', () => browser.destroy())
    browser.pipe(remote).pipe(browser)
  })
  upstream.on('response', response => {
    response.resume()
    browser.end(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\nConnection: close\r\n\r\n`)
  })
  upstream.on('error', () => browser.destroy())
  browser.on('close', () => upstream.destroy())
  upstream.end()
})

server.listen(Number(port), '127.0.0.1', () => console.log(`http://${localHost}/`))
