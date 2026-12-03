// 仅本机的页面联调替身。两个随机端口分别服务账号与管理页面，假数据只在本进程存活。
// 第三方的发现、授权与选择假用户用现有 mock 服务；回调后只记录决定，不发 token 请求。
import { spawn } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { startAuthorizationServer } from '../../../tools/mock-oauth/authorization-server.mjs'
import { loadConfig } from '../../../tools/mock-oauth/config.mjs'
import { MinimalClient } from '../../../tools/mock-oauth/test/minimal-client.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const scratch = await mkdtemp(join(tmpdir(), 'jx-connector-pages-'))
// 每个本机假服务只模拟一个会话，各自的随机密钥随进程退出丢弃。
const csrfKeys = { auth: randomBytes(32), admin: randomBytes(32) }
const clientSecret = randomBytes(32).toString('base64url')
const resourceSecret = randomBytes(32).toString('base64url')
const connector = { id: 'work-orders', display_name: '工单服务' }
const grantId = randomUUID()
const tenantId = randomUUID()
const memberId = randomUUID()
const today = new Date().toISOString().slice(0, 10)
const from = new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10)
const pagePath = '/login/account/connections'
const usage = { from, to: today, items: [{ connector_id: connector.id, date: today, requests: 7, refused: 1, upstream_errors: 0 }] }
const flows = new Map()
let enabled = false, connected = false, revision = 0, connectedAt
let identity, gateway, oauth, resource, client
let closing = false

function response(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}
function expectedContext(kind, token) {
  return createHmac('sha256', csrfKeys[kind]).update(token).digest('base64url')
}
function issueCsrf(kind) {
  const token = randomBytes(32).toString('base64url')
  return { token, connection_context: expectedContext(kind, token) }
}
async function serve(kind, req, res) {
  const origin = kind === 'auth' ? identity.origin : gateway.origin
  if (req.headers.host !== new URL(origin).host) return response(res, 403, {})
  const url = new URL(req.url, origin), path = url.pathname, method = req.method
  if (method === 'GET' && (path === pagePath && kind === 'auth' || path === '/admin/' && kind === 'admin')) {
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' })
    return res.end(await readFile(join(root, 'dist', kind, 'index.html')))
  }
  const asset = kind === 'auth' ? '/login/assets/' : '/admin/assets/'
  if (method === 'GET' && path.startsWith(asset) && /^[a-zA-Z0-9_.-]+$/.test(path.slice(asset.length))) {
    const types = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp' }
    const data = await readFile(join(root, 'dist', kind, 'assets', basename(path)))
    res.writeHead(200, { 'content-type': types[path.split('.').at(-1)] ?? 'application/octet-stream' })
    return res.end(data)
  }
  if (method !== 'GET') {
    const token = req.headers['x-fixture-csrf']
    if (req.headers.origin !== origin || typeof token !== 'string' || !token || req.headers['x-connection-context'] !== expectedContext(kind, token)) return response(res, 400, {})
  }
  if (kind === 'admin') {
    if (method === 'GET' && path === '/auth/session') return response(res, 200, { subject: 'demo', kind: 'user', tenantId, membershipId: memberId, displayName: '演示管理员' })
    if (method === 'GET' && path === '/auth/csrf') return response(res, 200, { headerName: 'X-Fixture-Csrf', ...issueCsrf(kind) })
    if (method === 'GET' && path === '/api/connections/admin/connectors') return response(res, 200, { items: [{ connector, enabled, revision, status: 'available', connected_members: Number(connected) }] })
    if (method === 'GET' && path === '/api/connections/admin/usage') return response(res, 200, usage)
    if (method === 'GET' && path === '/api/connections/admin/grants') return response(res, 200, { total: Number(connected), items: connected ? [{ id: grantId, connector_id: connector.id, member: { membership_id: memberId, display_name: '示例成员' }, status: 'connected', connected_at: connectedAt }] : [] })
    if (method === 'PUT' && path === '/api/connections/admin/connectors/' + connector.id) {
      const chunks = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        if (length > 16384) return response(res, 413, {})
        chunks.push(chunk)
      }
      const edit = JSON.parse(Buffer.concat(chunks))
      if (edit.expected_revision !== revision) return response(res, 409, { code: 'CONFLICT' })
      if (typeof edit.enabled !== 'boolean') return response(res, 400, {})
      const revoking = !edit.enabled && connected ? 1 : 0
      if (enabled !== edit.enabled) revision++
      enabled = edit.enabled
      if (!enabled) connected = false
      return response(res, 200, { enabled, revision, revoking })
    }
    if (method === 'POST' && path === '/api/connections/admin/grants/' + grantId + ':revoke') {
      connected = false; return response(res, 200, { upstream_revocation: 'revoked' })
    }
  } else {
    if (method === 'GET' && path === '/api/identity/me') return response(res, 200, { person_id: 'demo', tenant_id: tenantId, membership_id: memberId, identity_revision: 1 })
    if (method === 'GET' && path === '/api/identity/csrf') return response(res, 200, { header: 'X-Fixture-Csrf', ...issueCsrf(kind) })
    if (method === 'GET' && path === '/api/identity/connections') return response(res, 200, { items: !enabled ? [] : [connected ? { connector, status: 'connected', connected_at: connectedAt, scopes: ['read'] } : { connector, status: 'not_connected' }] })
    if (method === 'GET' && path === '/api/identity/connections/usage') return response(res, 200, usage)
    if (method === 'POST' && path === '/api/identity/connections/' + connector.id + '/begin' && enabled) {
      const pending = client.startAuthorization({ scope: 'read' }), flow = randomUUID()
      flows.set(flow, { pending, status: 'pending' })
      return response(res, 200, { flow, redirect_uri: pending.url, expires_at: new Date(Date.now() + 600000).toISOString() })
    }
    if (method === 'GET' && path === '/connect/grant/callback/work-orders') {
      const found = [...flows].find(([, v]) => v.status === 'pending' && v.pending.state === url.searchParams.get('state'))
      if (!found) return response(res, 422, {})
      const [flow, result] = found
      const reply = client.readCallback(result.pending, url.href)
      const ok = !!reply.code && enabled
      result.status = ok ? 'completed' : 'failed'
      if (!ok) {
        const code = enabled ? 'CONNECTION_DENIED' : 'CONNECTION_NOT_ENABLED'
        result.error = { type: 'about:blank', title: '连接未完成', status: enabled ? 422 : 409, code, message: enabled ? '对方拒绝了授权。' : '工作空间已停用连接器。', trace_id: randomBytes(16).toString('hex') }
      }
      if (ok) { connected = true; connectedAt = new Date().toISOString() }
      res.writeHead(302, { location: pagePath + '?flow=' + flow, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); return res.end()
    }
    if (method === 'GET' && path.startsWith('/api/identity/connection-flows/')) {
      const flow = flows.get(path.slice('/api/identity/connection-flows/'.length))
      return flow ? response(res, 200, { connector, status: flow.status, ...(flow.status === 'failed' ? { error: flow.error } : {}) }) : response(res, 404, {})
    }
    if (method === 'POST' && path === '/api/identity/connections/work-orders:disconnect') {
      connected = false; return response(res, 200, { upstream_revocation: 'revoked' })
    }
  }
  response(res, 404, {})
}

async function listen(kind) {
  const server = createServer((req, res) => { serve(kind, req, res).catch(() => { if (!res.headersSent) response(res, 500, {}); else res.destroy() }) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { server, origin: 'http://127.0.0.1:' + server.address().port }
}
async function stop() {
  if (closing) return
  closing = true
  if (resource && resource.exitCode === null && !resource.signalCode) {
    const done = once(resource, 'exit'); resource.kill('SIGTERM'); await done
  }
  await oauth?.close()
  identity?.server.close(); gateway?.server.close()
  await rm(scratch, { recursive: true, force: true })
}
try {
  identity = await listen('auth'); gateway = await listen('admin')
  const redirectUri = identity.origin + '/connect/grant/callback/work-orders'
  oauth = await startAuthorizationServer(loadConfig({ MOCK_OAUTH_PORT: '0', MOCK_OAUTH_CLIENT_ID: 'pages', MOCK_OAUTH_CLIENT_SECRET: clientSecret,
    MOCK_OAUTH_REDIRECT_URIS: redirectUri, MOCK_OAUTH_RS_ID: 'resource', MOCK_OAUTH_RS_SECRET: resourceSecret }))
  resource = spawn(process.execPath, [fileURLToPath(new URL('../../../tools/mock-connector/server.mjs', import.meta.url))], {
    env: { MOCK_CONNECTOR_AUTH: 'oauth', MOCK_CONNECTOR_PORT: '0', MOCK_CONNECTOR_OAUTH_ISSUER: oauth.issuer, MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'resource', MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: resourceSecret, MOCK_CONNECTOR_LOG: join(scratch, 'connector.jsonl') },
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const lines = createInterface({ input: resource.stdout })
  let url
  for await (const line of lines) {
    const match = /http:\/\/127\.0\.0\.1:\d+\/mcp/.exec(line)
    if (match) { url = match[0]; break }
  }
  if (!url) throw new Error('假连接器未能启动。')
  client = new MinimalClient({ clientId: 'pages', clientSecret, redirectUri })
  await client.discover(url)
  console.log('管理页 ' + gateway.origin + '/admin/?section=connectors')
  console.log('账号页 ' + identity.origin + pagePath)
  for (const event of ['SIGTERM', 'SIGINT']) process.once(event, () => { void stop() })
} catch {
  console.error('连接器页面替身启动失败，请先构建管理端和认证页。')
  await stop(); process.exitCode = 1
}
