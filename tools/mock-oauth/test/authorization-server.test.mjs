// 假授权服务器的 HTTP 一层：元数据、授权端点和授权页、令牌端点的客户端认证、吊销、内省、故障注入、日志。
// 在进程里起（端口 0、假时钟），用 fetch 直接发请求；最后起一次命令行入口。
// 跑法：node --test tools/mock-oauth/test/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAuthorizationServer } from '../authorization-server.mjs'
import { fingerprint } from '../grants.mjs'
import { REDIRECT, basic, fakeClock, pkcePair, postForm, postJson, randomSecret, testConfig, txnOf } from './helpers.mjs'

const RESOURCE = 'http://127.0.0.1:3193/mcp'
const clock = fakeClock()
const logs = []
const { config, secrets } = testConfig()
let server
let issuer

before(async () => {
  server = await startAuthorizationServer(config, { now: clock.now, log: (entry) => logs.push(entry) })
  issuer = server.issuer
})

after(async () => {
  await server?.close()
})

/** 一个合格的授权请求的参数（可以覆盖、可以去掉某项：给 undefined）。 */
function authorizeUrl(overrides = {}, pkce = pkcePair()) {
  const params = {
    response_type: 'code', client_id: 'jx-platform', redirect_uri: REDIRECT, code_challenge: pkce.challenge,
    code_challenge_method: 'S256', resource: RESOURCE, state: 'state-123', ...overrides,
  }
  const url = new URL(`${issuer}/authorize`)
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined) url.searchParams.append(key, item)
  }
  return url.href
}

/** 走到授权页、点允许，返回回跳地址里的参数和 PKCE。 */
async function authorizeCode(overrides = {}, user = 'alice') {
  const pkce = pkcePair()
  const page = await fetch(authorizeUrl(overrides, pkce))
  assert.equal(page.status, 200)
  const decision = await postForm(`${issuer}/authorize`, { txn: txnOf(await page.text()), user, decision: 'allow' })
  assert.equal(decision.status, 303)
  return { callback: new URL(decision.headers.get('location')), pkce }
}

const platform = () => basic('jx-platform', secrets.platform)
const connector = () => basic('mock-connector', secrets.connector)

async function tokensFor(user = 'alice') {
  const { callback, pkce } = await authorizeCode({}, user)
  const response = await postForm(`${issuer}/token`, { grant_type: 'authorization_code', code: callback.searchParams.get('code'), code_verifier: pkce.verifier, resource: RESOURCE }, { authorization: platform() })
  assert.equal(response.status, 200)
  return response.json()
}

test('元数据：只支持 S256、回应里带 iss、有吊销和内省端点、没有登记端点', async () => {
  const response = await fetch(`${issuer}/.well-known/oauth-authorization-server`)
  assert.equal(response.status, 200)
  const metadata = await response.json()
  assert.equal(metadata.issuer, issuer)
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256'])
  assert.equal(metadata.authorization_response_iss_parameter_supported, true)
  assert.equal(metadata.revocation_endpoint, `${issuer}/revoke`)
  assert.equal(metadata.introspection_endpoint, `${issuer}/introspect`)
  assert.equal(metadata.token_endpoint, `${issuer}/token`)
  assert.equal(metadata.authorization_endpoint, `${issuer}/authorize`)
  assert.equal('registration_endpoint' in metadata, false)
  assert.equal(metadata.client_id_metadata_document_supported, false)
  assert.deepEqual(metadata.grant_types_supported, ['authorization_code', 'refresh_token'])
  assert.equal('scopes_supported' in metadata, false, '没配 scope 时不写')
  assert.deepEqual(await (await fetch(`${issuer}/healthz`)).json(), { ok: true, service: 'jiangxin-mock-oauth' })
})

test('授权端点：客户端不认识、没带回调地址、回调地址不是逐字相同，都停在错误页，不回跳', async () => {
  const cases = [
    [{ client_id: 'nobody' }, 'invalid_client'],
    [{ client_id: undefined }, 'invalid_client'],
    [{ redirect_uri: undefined }, 'invalid_request'],
    [{ redirect_uri: `${REDIRECT}/` }, 'invalid_redirect_uri'],
    [{ redirect_uri: 'http://127.0.0.1:10/callback' }, 'invalid_redirect_uri'],
    [{ redirect_uri: 'HTTP://127.0.0.1:9/callback' }, 'invalid_redirect_uri'],
    [{ redirect_uri: 'http://127.0.0.1:9/other' }, 'invalid_redirect_uri'],
    [{ client_id: ['jx-platform', 'jx-platform'] }, 'invalid_request'],
  ]
  for (const [overrides, code] of cases) {
    const response = await fetch(authorizeUrl(overrides), { redirect: 'manual' })
    assert.equal(response.status, 400, JSON.stringify(overrides))
    assert.equal(response.headers.get('location'), null, '不回跳')
    assert.match(await response.text(), new RegExp(`data-mock-oauth-error="${code}"`), JSON.stringify(overrides))
  }
})

test('授权端点：别的参数不对时带着错误回跳，带上原样的 state 和 iss', async () => {
  const cases = [
    [{ code_challenge: undefined }, 'invalid_request'],
    [{ code_challenge_method: undefined }, 'invalid_request'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge: 'too-short' }, 'invalid_request'],
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ response_type: undefined }, 'invalid_request'],
    [{ resource: undefined }, 'invalid_target'],
    [{ resource: [RESOURCE, 'http://127.0.0.1:9/other'] }, 'invalid_target'],
    [{ resource: 'https://mcp.example.test/mcp#frag' }, 'invalid_target'],
    [{ resource: 'mcp.example.test' }, 'invalid_target'],
    [{ scope: 'a"b' }, 'invalid_scope'],
    [{ code_challenge_method: ['S256', 'S256'] }, 'invalid_request'],
  ]
  for (const [overrides, code] of cases) {
    const response = await fetch(authorizeUrl(overrides), { redirect: 'manual' })
    assert.equal(response.status, 302, JSON.stringify(overrides))
    const location = new URL(response.headers.get('location'))
    assert.equal(`${location.origin}${location.pathname}`, REDIRECT)
    assert.equal(location.searchParams.get('error'), code, JSON.stringify(overrides))
    assert.equal(location.searchParams.get('state'), 'state-123')
    assert.equal(location.searchParams.get('iss'), issuer)
    assert.equal(location.searchParams.get('code'), null)
  }
  const repeated = await fetch(authorizeUrl({ state: ['a', 'b'] }), { redirect: 'manual' })
  const location = new URL(repeated.headers.get('location'))
  assert.equal(location.searchParams.get('error'), 'invalid_request')
  assert.equal(location.searchParams.get('state'), null, 'state 重复时不回带')
})

test('授权页：显示客户端、回调主机、要访问的服务，假用户可选，内容都转义；页面带安全头', async () => {
  const response = await fetch(authorizeUrl({ scope: 'read', state: '<script>x</script>' }))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/)
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const html = await response.text()
  assert.match(html, /匠心平台（测试）/)
  assert.match(html, /data-mock-oauth-redirect-host="">127\.0\.0\.1:9</)
  assert.match(html, /http:\/\/127\.0\.0\.1:3193\/mcp/)
  assert.match(html, /data-mock-oauth-user="alice"/)
  assert.match(html, /data-mock-oauth-user="bob"/)
  assert.match(html, /data-mock-oauth-decision="allow"/)
  assert.match(html, /data-mock-oauth-decision="deny"/)
  assert.equal(html.includes('<script>'), false, '页面里没有脚本，state 也不进页面')
  assert.ok(txnOf(html))
})

test('授权页提交：允许回跳带授权码、state、iss；拒绝带 access_denied；同一页只能提交一次；假用户要认识', async () => {
  const { callback } = await authorizeCode({ redirect_uri: 'https://platform.example.test/oauth/callback?tenant=demo' })
  assert.equal(`${callback.origin}${callback.pathname}`, 'https://platform.example.test/oauth/callback')
  assert.equal(callback.searchParams.get('tenant'), 'demo', '登记的回调地址里原有的查询参数留着')
  assert.equal(callback.searchParams.get('state'), 'state-123')
  assert.equal(callback.searchParams.get('iss'), issuer)
  assert.ok(callback.searchParams.get('code'))

  const page = await (await fetch(authorizeUrl())).text()
  const denied = await postForm(`${issuer}/authorize`, { txn: txnOf(page), decision: 'deny' })
  assert.equal(denied.status, 303)
  const deniedUrl = new URL(denied.headers.get('location'))
  assert.equal(deniedUrl.searchParams.get('error'), 'access_denied')
  assert.equal(deniedUrl.searchParams.get('state'), 'state-123')
  assert.equal(deniedUrl.searchParams.get('iss'), issuer)
  assert.equal(deniedUrl.searchParams.get('code'), null)
  const again = await postForm(`${issuer}/authorize`, { txn: txnOf(page), decision: 'allow', user: 'alice' })
  assert.equal(again.status, 400, '同一页只能提交一次')
  assert.equal(again.headers.get('location'), null)

  const other = await (await fetch(authorizeUrl())).text()
  const unknownUser = await postForm(`${issuer}/authorize`, { txn: txnOf(other), decision: 'allow', user: 'mallory' })
  assert.equal(unknownUser.status, 400)
  const nothing = await postForm(`${issuer}/authorize`, { txn: txnOf(await (await fetch(authorizeUrl())).text()) })
  assert.equal(nothing.status, 400)
  const expiredPage = await (await fetch(authorizeUrl())).text()
  clock.advance(10 * 60 * 1000)
  const expired = await postForm(`${issuer}/authorize`, { txn: txnOf(expiredPage), decision: 'allow', user: 'alice' })
  assert.equal(expired.status, 400, '授权页放了十分钟就作废')
})

test('令牌端点：Basic 和表单两种客户端认证；两种一起用、密钥不对、受保护资源的身份都拒绝；回应不缓存', async () => {
  const viaPost = await authorizeCode()
  const post = await postForm(`${issuer}/token`, {
    grant_type: 'authorization_code', code: viaPost.callback.searchParams.get('code'), code_verifier: viaPost.pkce.verifier,
    resource: RESOURCE, client_id: 'jx-platform', client_secret: secrets.platform, redirect_uri: REDIRECT,
  })
  assert.equal(post.status, 200)
  assert.equal(post.headers.get('cache-control'), 'no-store')
  assert.equal(post.headers.get('pragma'), 'no-cache')
  const tokens = await post.json()
  assert.equal(tokens.token_type, 'Bearer')
  assert.equal(tokens.expires_in, 3600)

  const both = await postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: RESOURCE, client_secret: secrets.platform }, { authorization: platform() })
  assert.equal(both.status, 400)
  assert.equal((await both.json()).error, 'invalid_request')

  const wrong = await postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: RESOURCE }, { authorization: basic('jx-platform', 'wrong') })
  assert.equal(wrong.status, 401)
  assert.match(wrong.headers.get('www-authenticate'), /^Basic /)
  assert.equal((await wrong.json()).error, 'invalid_client')

  const asResource = await postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: RESOURCE }, { authorization: connector() })
  assert.equal(asResource.status, 401, '受保护资源的身份不能换令牌')
  const none = await postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: RESOURCE })
  assert.equal(none.status, 401)
  const bearer = await postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: RESOURCE }, { authorization: `Bearer ${tokens.access_token}` })
  assert.equal(bearer.status, 401)

  const refreshed = await postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, resource: RESOURCE }, { authorization: platform() })
  assert.equal(refreshed.status, 200, '上面被拒的几次没有动到刷新令牌')
})

test('令牌端点：不支持的授权方式、缺 resource、内容类型不对、请求体太大、方法不对', async () => {
  const unsupported = await postForm(`${issuer}/token`, { grant_type: 'client_credentials' }, { authorization: platform() })
  assert.equal((await unsupported.json()).error, 'unsupported_grant_type')
  const missingGrant = await postForm(`${issuer}/token`, {}, { authorization: platform() })
  assert.equal((await missingGrant.json()).error, 'invalid_request')
  const { callback, pkce } = await authorizeCode()
  const noResource = await postForm(`${issuer}/token`, { grant_type: 'authorization_code', code: callback.searchParams.get('code'), code_verifier: pkce.verifier }, { authorization: platform() })
  assert.equal((await noResource.json()).error, 'invalid_target')
  const json = await fetch(`${issuer}/token`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: platform() }, body: '{}' })
  assert.equal(json.status, 400)
  assert.equal((await json.json()).error, 'invalid_request')
  const huge = await fetch(`${issuer}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `x=${'a'.repeat(70 * 1024)}` })
  assert.equal(huge.status, 413)
  const get = await fetch(`${issuer}/token`)
  assert.equal(get.status, 405)
  assert.equal(get.headers.get('allow'), 'POST')
  const missing = await fetch(`${issuer}/nope`)
  assert.equal(missing.status, 404)
})

test('吊销：要客户端认证；不认识的令牌也回 200；别的客户端的令牌拒绝；吊销以后内省无效', async () => {
  const tokens = await tokensFor()
  const unauthenticated = await postForm(`${issuer}/revoke`, { token: tokens.access_token })
  assert.equal(unauthenticated.status, 401)
  const unknown = await postForm(`${issuer}/revoke`, { token: 'unknown-token' }, { authorization: platform() })
  assert.equal(unknown.status, 200)
  const foreign = await postForm(`${issuer}/revoke`, { token: tokens.access_token }, { authorization: basic('other-client', secrets.other) })
  assert.equal(foreign.status, 400)
  assert.equal((await foreign.json()).error, 'invalid_grant')
  const before = await (await postForm(`${issuer}/introspect`, { token: tokens.access_token }, { authorization: connector() })).json()
  assert.equal(before.active, true)
  const revoked = await postForm(`${issuer}/revoke`, { token: tokens.refresh_token, token_type_hint: 'refresh_token' }, { authorization: platform() })
  assert.equal(revoked.status, 200)
  const after = await (await postForm(`${issuer}/introspect`, { token: tokens.access_token }, { authorization: connector() })).json()
  assert.deepEqual(after, { active: false }, '吊销刷新令牌连带访问令牌')
})

test('内省：要受保护资源的身份（客户端的身份不行）；回主体、受众、发行方、到期时间', async () => {
  const tokens = await tokensFor('bob')
  const asClient = await postForm(`${issuer}/introspect`, { token: tokens.access_token }, { authorization: platform() })
  assert.equal(asClient.status, 401)
  const none = await postForm(`${issuer}/introspect`, { token: tokens.access_token })
  assert.equal(none.status, 401)
  const viaPost = await postForm(`${issuer}/introspect`, { token: tokens.access_token, client_id: 'mock-connector', client_secret: secrets.connector })
  const info = await viaPost.json()
  assert.equal(info.active, true)
  assert.equal(info.sub, 'bob')
  assert.equal(info.aud, RESOURCE)
  assert.equal(info.iss, issuer)
  assert.equal(info.client_id, 'jx-platform')
  assert.equal(info.exp, Math.floor((clock.now() + 3600_000) / 1000))
  assert.deepEqual(await (await postForm(`${issuer}/introspect`, { token: tokens.refresh_token }, { authorization: connector() })).json(), { active: false })
})

test('故障注入：令牌端点暂时失败（授权码不受影响）、刷新暂时不可用、刷新失败要重新连接、内省和吊销失败、提前失效、清掉', async () => {
  const { callback, pkce } = await authorizeCode()
  const exchange = () => postForm(`${issuer}/token`, { grant_type: 'authorization_code', code: callback.searchParams.get('code'), code_verifier: pkce.verifier, resource: RESOURCE }, { authorization: platform() })
  assert.equal((await postJson(`${issuer}/_mock/faults`, { endpoint: 'token', count: 2, status: 502 })).status, 200)
  assert.deepEqual((await (await fetch(`${issuer}/_mock/faults`)).json()).endpoints.token, { count: 2, status: 502 })
  for (let i = 0; i < 2; i += 1) {
    const failed = await exchange()
    assert.equal(failed.status, 502)
    assert.equal((await failed.json()).error, 'temporarily_unavailable')
  }
  const ok = await exchange()
  assert.equal(ok.status, 200, '故障用完以后授权码照样能换')
  const tokens = await ok.json()

  const refresh = (token) => postForm(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: token, resource: RESOURCE }, { authorization: platform() })
  await postJson(`${issuer}/_mock/faults`, { refresh: 'unavailable' })
  assert.equal((await refresh(tokens.refresh_token)).status, 503)
  const next = await refresh(tokens.refresh_token)
  assert.equal(next.status, 200, '暂时不可用不动刷新令牌')
  const rotated = await next.json()

  await postJson(`${issuer}/_mock/faults`, { refresh: 'invalid_grant' })
  const dead = await refresh(rotated.refresh_token)
  assert.equal(dead.status, 400)
  assert.equal((await dead.json()).error, 'invalid_grant')
  assert.deepEqual(await (await postForm(`${issuer}/introspect`, { token: rotated.access_token }, { authorization: connector() })).json(), { active: false }, '要重新连接：这一串授权作废')
  assert.equal((await refresh(rotated.refresh_token)).status, 400)

  const fresh = await tokensFor()
  await postJson(`${issuer}/_mock/faults`, { endpoint: 'introspect' })
  assert.equal((await postForm(`${issuer}/introspect`, { token: fresh.access_token }, { authorization: connector() })).status, 503)
  await postJson(`${issuer}/_mock/faults`, { endpoint: 'revoke', status: 500 })
  assert.equal((await postForm(`${issuer}/revoke`, { token: fresh.access_token }, { authorization: platform() })).status, 500)

  const expire = await postJson(`${issuer}/_mock/expire`, { fingerprint: fingerprint(fresh.access_token) })
  assert.deepEqual(await expire.json(), { ok: true, type: 'access' })
  assert.deepEqual(await (await postForm(`${issuer}/introspect`, { token: fresh.access_token }, { authorization: connector() })).json(), { active: false })
  assert.equal((await postJson(`${issuer}/_mock/expire`, { fingerprint: 'sha256:000000000000' })).status, 404)

  for (const bad of [{ endpoint: 'authorize' }, { endpoint: 'token', status: 404 }, { refresh: 'maybe' }, { count: 0, endpoint: 'token' }, {}, null]) {
    assert.equal((await postJson(`${issuer}/_mock/faults`, bad)).status, 400, JSON.stringify(bad))
  }
  const textPlain = await fetch(`${issuer}/_mock/faults`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"endpoint":"token"}' })
  assert.equal(textPlain.status, 400, '只认 application/json，网页上的简单请求进不来')
  await postJson(`${issuer}/_mock/faults`, { endpoint: 'token', count: 5 })
  assert.equal((await postJson(`${issuer}/_mock/reset`, {})).status, 200)
  assert.deepEqual(await (await fetch(`${issuer}/_mock/faults`)).json(), { endpoints: {}, refresh: null })
})

test('日志：每个请求一条，令牌、授权码、校验串、客户端密钥、state 都不出现原文，只有指纹', async () => {
  const { callback, pkce } = await authorizeCode()
  const code = callback.searchParams.get('code')
  const tokens = await (await postForm(`${issuer}/token`, { grant_type: 'authorization_code', code, code_verifier: pkce.verifier, resource: RESOURCE }, { authorization: platform() })).json()
  await postForm(`${issuer}/introspect`, { token: tokens.access_token }, { authorization: connector() })
  const text = JSON.stringify(logs)
  for (const secret of [code, pkce.verifier, tokens.access_token, tokens.refresh_token, secrets.platform, secrets.connector, secrets.other, 'state-123']) {
    assert.equal(text.includes(secret), false, '日志里出现了原文')
  }
  const exchange = logs.find((entry) => entry.codeFingerprint === fingerprint(code) && entry.path === '/token')
  assert.equal(exchange.accessFingerprint, fingerprint(tokens.access_token))
  assert.equal(exchange.verifierFingerprint, fingerprint(pkce.verifier))
  assert.equal(exchange.subject, 'alice')
  assert.equal(exchange.client, 'jx-platform')
  assert.ok(logs.some((entry) => entry.path === '/authorize' && entry.method === 'GET' && entry.status === 200 && entry.stateFingerprint === fingerprint('state-123')),
    '授权请求那一行记 state 的指纹')
})

test('允许的 resource 和 scope：配了以后，名单外的回 invalid_target、invalid_scope；受保护资源绑了资源标识时只认受众是它的', async () => {
  const strict = testConfig({ resources: [RESOURCE], scopes: ['read'] })
  const boundSecret = randomSecret()
  strict.config.resourceServers.set('bound', { id: 'bound', secret: boundSecret, resource: 'http://127.0.0.1:9/elsewhere' })
  const local = await startAuthorizationServer(strict.config, { now: clock.now })
  try {
    const pkce = pkcePair()
    const url = (params) => {
      const target = new URL(`${local.issuer}/authorize`)
      const all = { response_type: 'code', client_id: 'jx-platform', redirect_uri: REDIRECT, code_challenge: pkce.challenge, code_challenge_method: 'S256', resource: RESOURCE, ...params }
      for (const [key, value] of Object.entries(all)) target.searchParams.append(key, value)
      return target.href
    }
    const errorOf = async (params) => new URL((await fetch(url(params), { redirect: 'manual' })).headers.get('location')).searchParams.get('error')
    assert.equal(await errorOf({ resource: 'http://127.0.0.1:9/other' }), 'invalid_target')
    assert.equal(await errorOf({ scope: 'write' }), 'invalid_scope')
    assert.deepEqual((await (await fetch(`${local.issuer}/.well-known/oauth-authorization-server`)).json()).scopes_supported, ['read'])
    const page = await fetch(url({ scope: 'read' }))
    const decision = await postForm(`${local.issuer}/authorize`, { txn: txnOf(await page.text()), user: 'alice', decision: 'allow' })
    const code = new URL(decision.headers.get('location')).searchParams.get('code')
    const tokens = await (await postForm(`${local.issuer}/token`, { grant_type: 'authorization_code', code, code_verifier: pkce.verifier, resource: RESOURCE }, { authorization: basic('jx-platform', strict.secrets.platform) })).json()
    assert.equal(tokens.scope, 'read')
    const boundView = await (await postForm(`${local.issuer}/introspect`, { token: tokens.access_token }, { authorization: basic('bound', boundSecret) })).json()
    assert.deepEqual(boundView, { active: false }, '绑了别的资源标识的受保护资源看不到这个令牌')
  } finally {
    await local.close()
  }
})

test('命令行入口：读环境变量起服务、打印实际地址、日志写进文件；配置不对时以 2 退出', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'jx-mock-oauth-'))
  const serverPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs')
  const secret = randomSecret()
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, MOCK_OAUTH_PORT: '0', MOCK_OAUTH_LOG: join(scratch, 'requests.jsonl'), MOCK_OAUTH_CLIENT_ID: 'jx-platform', MOCK_OAUTH_CLIENT_SECRET: secret, MOCK_OAUTH_REDIRECT_URIS: REDIRECT },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const base = await new Promise((resolve, reject) => {
      let out = ''
      child.stdout.on('data', (chunk) => {
        out += chunk
        const match = /在 (http:\/\/127\.0\.0\.1:\d+) 上监听/.exec(out)
        if (match) resolve(match[1])
      })
      child.on('exit', (code) => reject(new Error(`假授权服务器提前退出：${code}`)))
    })
    const metadata = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json()
    assert.equal(metadata.issuer, base)
    await postForm(`${base}/token`, { grant_type: 'authorization_code', code: 'x', code_verifier: 'y', resource: RESOURCE }, { authorization: basic('jx-platform', secret) })
    const log = readFileSync(join(scratch, 'requests.jsonl'), 'utf8')
    assert.match(log, /"path":"\/token"/)
    assert.equal(log.includes(secret), false)
  } finally {
    child.kill('SIGTERM')
  }
  const bad = spawn(process.execPath, [serverPath], { env: { ...process.env, MOCK_OAUTH_HOST: '0.0.0.0' }, stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  bad.stderr.on('data', (chunk) => { stderr += chunk })
  const code = await new Promise((resolve) => bad.on('exit', resolve))
  assert.equal(code, 2)
  assert.match(stderr, /回环地址/)
  rmSync(scratch, { recursive: true, force: true })
})
