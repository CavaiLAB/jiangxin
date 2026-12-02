// 假连接器的 OAuth 方式：受保护资源元数据、401 的 WWW-Authenticate、经内省核令牌的各种结果、whoami、日志。
// 授权服务器用测试里的一个替身（元数据加内省端点，内省的回答由测试指定），假连接器起真进程（随机端口）。
// 和真的假授权服务器连起来的整条流程在 tools/mock-oauth/test/flow.test.mjs。
// 跑法：node --test tools/mock-connector/test/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { authorizationServerMetadataUrl, bearerToken, protectedResourceMetadataUrl } from '../oauth.mjs'

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs')
const SECRET = randomBytes(18).toString('base64url')
const scratch = mkdtempSync(join(tmpdir(), 'jx-mock-connector-oauth-'))
const LOG = join(scratch, 'requests.jsonl')

/** 授权服务器的替身：内省按 answers 里的回答回；记下每次内省请求。 */
const stub = { issuer: '', metadataIssuer: undefined, answers: new Map(), requests: [], introspectStatus: 200 }
let stubServer
let child
let base
let resource

function startStub() {
  stubServer = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks).toString('utf8')
    if (req.method === 'GET' && req.url === '/.well-known/oauth-authorization-server') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ issuer: stub.metadataIssuer ?? stub.issuer, introspection_endpoint: `${stub.issuer}/introspect` }))
      return
    }
    if (req.method === 'POST' && req.url === '/introspect') {
      const form = new URLSearchParams(body)
      stub.requests.push({ authorization: req.headers.authorization, contentType: req.headers['content-type'], token: form.get('token'), hint: form.get('token_type_hint') })
      if (stub.introspectStatus !== 200) {
        res.writeHead(stub.introspectStatus, { 'content-type': 'application/json' })
        res.end('{"error":"temporarily_unavailable"}')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(stub.answers.get(form.get('token')) ?? { active: false }))
      return
    }
    res.writeHead(404)
    res.end()
  })
  return new Promise((resolve) => stubServer.listen(0, '127.0.0.1', () => {
    stub.issuer = `http://127.0.0.1:${stubServer.address().port}`
    resolve()
  }))
}

function startConnector(env) {
  const process_ = spawn(process.execPath, [SERVER], {
    env: { ...process.env, MOCK_CONNECTOR_PORT: '0', MOCK_CONNECTOR_LOG: LOG, MOCK_CONNECTOR_AUTH: 'oauth', MOCK_CONNECTOR_OAUTH_ISSUER: stub.issuer, MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'mock-connector', MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: SECRET, ...env },
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const ready = new Promise((resolve, reject) => {
    let out = ''
    process_.stdout.on('data', (chunk) => {
      out += chunk
      const match = /http:\/\/127\.0\.0\.1:(\d+)\/mcp 上监听/.exec(out)
      if (match) resolve(`http://127.0.0.1:${match[1]}`)
    })
    process_.on('exit', (code) => reject(new Error(`假连接器提前退出：${code}`)))
  })
  return { process: process_, ready }
}

before(async () => {
  await startStub()
  const started = startConnector({})
  child = started.process
  base = await started.ready
  resource = `${base}/mcp`
})

after(() => {
  child?.kill('SIGTERM')
  stubServer?.close()
  stubServer?.closeAllConnections()
  rmSync(scratch, { recursive: true, force: true })
})

const metadataUrl = () => `${base}/.well-known/oauth-protected-resource/mcp`

const call = (token, body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'whoami', arguments: {} } }) =>
  fetch(resource, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token === null ? {} : { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  })

/** 登记一个令牌在替身那里的内省回答，返回令牌。 */
function token(answer) {
  const value = randomBytes(24).toString('base64url')
  stub.answers.set(value, answer)
  return value
}

const good = (extra = {}) => ({ active: true, token_type: 'Bearer', sub: 'alice', client_id: 'jx-platform', aud: resource, iss: stub.issuer, exp: Math.floor(Date.now() / 1000) + 600, ...extra })

test('地址的算法：受保护资源元数据插在主机和路径之间；授权服务器元数据同理；Bearer 的写法', () => {
  assert.equal(protectedResourceMetadataUrl('http://127.0.0.1:3193/mcp'), 'http://127.0.0.1:3193/.well-known/oauth-protected-resource/mcp')
  assert.equal(protectedResourceMetadataUrl('https://mcp.example.test/'), 'https://mcp.example.test/.well-known/oauth-protected-resource')
  assert.equal(authorizationServerMetadataUrl('http://127.0.0.1:3194'), 'http://127.0.0.1:3194/.well-known/oauth-authorization-server')
  assert.equal(authorizationServerMetadataUrl('https://auth.example.test/tenant1'), 'https://auth.example.test/.well-known/oauth-authorization-server/tenant1')
  assert.deepEqual(bearerToken(undefined), { result: 'missing' })
  assert.deepEqual(bearerToken('Basic abc'), { result: 'malformed' })
  assert.deepEqual(bearerToken('Bearer a b'), { result: 'malformed' })
  assert.deepEqual(bearerToken('bearer abc.DEF-_~+/=='), { result: 'token', token: 'abc.DEF-_~+/==' })
})

test('授权服务器的元数据里 issuer 对不上：不内省，回 503；对上以后照常', async () => {
  stub.metadataIssuer = 'http://127.0.0.1:1'
  const response = await call(token(good()))
  assert.equal(response.status, 503)
  assert.equal(stub.requests.length, 0, '元数据不可信时不往它的内省端点送令牌')
  stub.metadataIssuer = undefined
  assert.equal((await call(token(good()))).status, 200, '元数据没记住，下一次重新取')
})

test('受保护资源元数据：resource 和资源标识逐字相同，指向配置的授权服务器；只认 GET；根上的没有', async () => {
  const response = await fetch(metadataUrl())
  assert.equal(response.status, 200)
  const metadata = await response.json()
  assert.equal(metadata.resource, resource)
  assert.deepEqual(metadata.authorization_servers, [stub.issuer])
  assert.deepEqual(metadata.bearer_methods_supported, ['header'])
  assert.equal('scopes_supported' in metadata, false)
  assert.equal((await fetch(metadataUrl(), { method: 'POST' })).status, 405)
  assert.equal((await fetch(`${base}/.well-known/oauth-protected-resource`)).status, 404)
})

test('没带令牌或不是 Bearer：401，WWW-Authenticate 只带 resource_metadata，不带错误码', async () => {
  const expected = `Bearer resource_metadata="${metadataUrl()}"`
  const missing = await call(null)
  assert.equal(missing.status, 401)
  assert.equal(missing.headers.get('www-authenticate'), expected)
  const basic = await fetch(resource, { method: 'POST', headers: { authorization: 'Basic abc', 'content-type': 'application/json' }, body: '{}' })
  assert.equal(basic.status, 401)
  assert.equal(basic.headers.get('www-authenticate'), expected)
})

test('令牌不对：内省说无效、受众不是自己、发行方不对、过期、不是 Bearer、没有主体，都回 401 和 invalid_token', async () => {
  const cases = [
    [{ active: false }, 'invalid'],
    [good({ aud: 'http://127.0.0.1:9/other' }), 'audience'],
    [good({ aud: [`${resource}/`] }), 'audience'],
    [good({ aud: undefined }), 'audience'],
    [good({ iss: 'http://127.0.0.1:1' }), 'issuer'],
    [good({ iss: undefined }), 'issuer'],
    [good({ exp: Math.floor(Date.now() / 1000) - 1 }), 'expired'],
    [good({ token_type: 'refresh_token' }), 'invalid'],
    [good({ sub: undefined }), 'invalid'],
  ]
  for (const [answer, kind] of cases) {
    const response = await call(token(answer))
    assert.equal(response.status, 401, kind)
    const challenge = response.headers.get('www-authenticate')
    assert.equal(challenge.split(', ')[0], `Bearer resource_metadata="${metadataUrl()}"`)
    assert.ok(challenge.split(', ').some((part) => part === 'error="invalid_token"'), challenge)
  }
  const lines = readFileSync(LOG, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  for (const kind of ['invalid', 'audience', 'issuer', 'expired']) assert.ok(lines.some((line) => line.auth === kind), kind)
})

test('令牌对：受众是数组也行；whoami 回令牌的主体、客户端和指纹，不回原文；内省带着自己的身份和提示', async () => {
  const value = token(good({ sub: 'bob', aud: ['http://127.0.0.1:9/other', resource] }))
  const response = await call(value)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.result.structuredContent.user, 'bob')
  assert.equal(body.result.structuredContent.clientId, 'jx-platform')
  assert.equal(body.result.structuredContent.tokenFingerprint, `sha256:${createHash('sha256').update(value).digest('hex').slice(0, 12)}`)
  assert.equal(JSON.stringify(body).includes(value), false)
  const request = stub.requests.at(-1)
  assert.equal(request.token, value)
  assert.equal(request.hint, 'access_token')
  assert.equal(request.contentType, 'application/x-www-form-urlencoded')
  assert.equal(request.authorization, `Basic ${Buffer.from(`mock-connector:${SECRET}`).toString('base64')}`)
  const list = await (await call(value, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
  assert.deepEqual(list.result.tools.map((tool) => tool.name), ['whoami', 'echo', 'add'], '工具和 token 方式一样')
})

test('授权服务器的内省出错：回 503，不当成令牌不对', async () => {
  stub.introspectStatus = 500
  try {
    const response = await call(token(good()))
    assert.equal(response.status, 503)
    assert.equal((await response.json()).error, 'temporarily_unavailable')
  } finally {
    stub.introspectStatus = 200
  }
})

test('日志：令牌不出现原文；成功的请求记主体，whoami 记指纹', () => {
  const log = readFileSync(LOG, 'utf8')
  for (const value of stub.answers.keys()) assert.equal(log.includes(value), false)
  assert.equal(log.includes(SECRET), false)
  const lines = log.trim().split('\n').map((line) => JSON.parse(line))
  assert.ok(lines.some((line) => line.auth === 'ok' && line.subject === 'bob' && line.tool === 'whoami' && typeof line.tokenFingerprint === 'string'))
  assert.ok(lines.some((line) => line.auth === 'unavailable' && line.status === 503))
  assert.ok(lines.some((line) => line.metadata === 'protected-resource'))
})

test('启动参数：oauth 方式缺配置、方式写错、资源标识不对都以 2 退出；资源标识可以换成代理外面的地址', async () => {
  const exitCode = (env) => new Promise((resolve) => {
    const failed = spawn(process.execPath, [SERVER], { env: { ...process.env, MOCK_CONNECTOR_PORT: '0', MOCK_CONNECTOR_LOG: LOG, ...env }, stdio: 'ignore' })
    failed.on('exit', resolve)
  })
  assert.equal(await exitCode({ MOCK_CONNECTOR_AUTH: 'oauth' }), 2)
  assert.equal(await exitCode({ MOCK_CONNECTOR_AUTH: 'magic', MOCK_CONNECTOR_TOKEN: 'x' }), 2)
  assert.equal(await exitCode({ MOCK_CONNECTOR_AUTH: 'oauth', MOCK_CONNECTOR_OAUTH_ISSUER: stub.issuer, MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'a', MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: 'b', MOCK_CONNECTOR_RESOURCE: 'https://proxy.example.test/other' }), 2)

  const proxied = startConnector({ MOCK_CONNECTOR_RESOURCE: 'https://proxy.example.test/mcp' })
  try {
    const proxiedBase = await proxied.ready
    const metadata = await (await fetch(`${proxiedBase}/.well-known/oauth-protected-resource/mcp`)).json()
    assert.equal(metadata.resource, 'https://proxy.example.test/mcp')
    const unauthenticated = await fetch(`${proxiedBase}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    assert.equal(unauthenticated.headers.get('www-authenticate'), 'Bearer resource_metadata="https://proxy.example.test/.well-known/oauth-protected-resource/mcp"')
    const forLocal = await fetch(`${proxiedBase}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token(good())}` }, body: '{}' })
    assert.equal(forLocal.status, 401, '受众是本机地址的令牌，到了用代理地址当资源标识的实例上也不认')
  } finally {
    proxied.process.kill('SIGTERM')
  }
})
