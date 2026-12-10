import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createServer, request as httpRequest } from 'node:http'
import { createVerifyServer } from './server.mjs'

test('只有同源 POST 接管请求返回控制口令', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'jx-verify-'))
  t.after(() => rm(dir, { recursive: true }))
  const passwordFile = join(dir, 'passwords')
  const control = randomBytes(6).toString('base64')
  const view = randomBytes(6).toString('base64')
  await writeFile(passwordFile, `${control}\n${view}\n`, { mode: 0o600 })

  const server = createVerifyServer({ passwordFile })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}`
  const options = { method: 'POST', headers: { Origin: origin } }

  for (const [path, password] of [['/api/view', view], ['/api/takeover', control], ['/api/view', view]]) {
    const response = await fetch(origin + path, options)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { password })
  }
  for (const path of ['/', '/desktop.js', '/desktop.css']) {
    const response = await fetch(origin + path)
    assert.equal(response.status, 200)
    assert.ok(!(await response.text()).includes(control))
  }

  assert.equal((await fetch(origin + '/api/takeover')).status, 405)
  assert.equal((await fetch(origin + '/api/takeover', { method: 'POST' })).status, 403)
  assert.equal((await fetch(origin + '/api/takeover', {
    method: 'POST', headers: { Origin: 'http://localhost' },
  })).status, 403)

  await writeFile(passwordFile, `${view}\n${view}\n`)
  assert.equal((await fetch(origin + '/api/view', options)).status, 503)
})

test('CubeSandbox 验证页需要当前实例口令，且只接受本机浏览器的同源请求', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'jx-verify-cube-'))
  t.after(() => rm(dir, { recursive: true }))
  const passwordFile = join(dir, 'passwords')
  const viewerTokenFile = join(dir, 'viewer-token')
  await writeFile(passwordFile, 'control8\nreadonly\n')

  const upstream = createServer((request, response) => response.writeHead(200).end())
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  upstream.on('upgrade', (request, socket) => {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
  })
  t.after(() => new Promise(resolve => upstream.close(resolve)))

  const server = createVerifyServer({ passwordFile, viewerTokenFile, upstreamPort: upstream.address().port })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const address = `http://127.0.0.1:${server.address().port}`
  const host = '127.0.0.1:55000'
  const token = randomBytes(32).toString('hex')
  const headers = { 'x-jx-viewer-host': host, 'x-jx-viewer-token': token }
  assert.equal((await fetch(address + '/health')).status, 200)
  assert.equal((await fetch(address, { headers })).status, 403)
  await writeFile(viewerTokenFile, token)
  assert.equal((await fetch(address)).status, 403)
  assert.equal((await fetch(address, { headers: { ...headers, 'x-jx-viewer-host': 'other.test' } })).status, 403)
  const page = await fetch(address, { headers })
  assert.equal(page.status, 200)
  assert.ok(page.headers.get('content-security-policy').includes(`ws://${host}`))

  const api = address + '/api/takeover'
  assert.equal((await fetch(api, { method: 'POST', headers: { ...headers, Origin: address } })).status, 403)
  const allowed = await fetch(api, { method: 'POST', headers: { ...headers, Origin: `http://${host}` } })
  assert.deepEqual(await allowed.json(), { password: 'control8' })

  const websocket = (headers) => new Promise((resolve, reject) => {
    const request = httpRequest(address + '/websockify', {
      headers: {
        ...headers, Connection: 'Upgrade', Upgrade: 'websocket',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Version': 13,
      },
    }, response => {
      response.resume()
      resolve(response.statusCode)
    })
    request.on('error', reject)
    request.end()
  })
  assert.equal(await websocket({ Origin: `http://${host}` }), 403)
  assert.equal(await websocket({ ...headers, Origin: address }), 403)
  assert.equal(await websocket({ ...headers, Origin: `http://${host}` }), 400)
})
