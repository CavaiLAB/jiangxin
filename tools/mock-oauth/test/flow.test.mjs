// 整条流程：测试里的最小客户端（顶替以后的平台，预登记的机密客户端）、假授权服务器（同进程，假时钟）、
// 假连接器（OAuth 方式，真进程，随机端口）连起来走一遍：发现、允许、拒绝、回调地址不对、PKCE 不对、授权码重放、
// 受众不对、到期后刷新、刷新令牌轮换与重放、吊销后内省无效、几种故障注入、不同的假用户，最后查两边的日志。
// 假时钟从现在开始、只往前走：假连接器自己还按真实时间核 exp，两边不会打架。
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
import { basic, fakeClock, pkcePair, postForm, postJson, randomSecret, REDIRECT, testConfig } from './helpers.mjs'
import { challengeParam, MinimalClient } from './minimal-client.mjs'

const CONNECTOR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mock-connector', 'server.mjs')
const OTHER_RESOURCE = 'http://127.0.0.1:9/other-mcp'
const ACCESS_TTL_MS = 3600_000

const clock = fakeClock(Date.now())
const { config, secrets } = testConfig()
const scratch = mkdtempSync(join(tmpdir(), 'jx-mock-oauth-flow-'))
const CONNECTOR_LOG = join(scratch, 'connector.jsonl')
const asLogs = []
let as
let connector
let connectorStderr = ''
let mcpUrl
let client

/** 起 OAuth 方式的假连接器，指向假授权服务器；环境里别的 MOCK_CONNECTOR_* 一概不带进去。 */
function startConnector(issuer) {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('MOCK_CONNECTOR_')))
  connector = spawn(process.execPath, [CONNECTOR], {
    env: {
      ...inherited,
      MOCK_CONNECTOR_AUTH: 'oauth',
      MOCK_CONNECTOR_OAUTH_ISSUER: issuer,
      MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'mock-connector',
      MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: secrets.connector,
      MOCK_CONNECTOR_PORT: '0',
      MOCK_CONNECTOR_LOG: CONNECTOR_LOG,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  connector.stderr.on('data', (chunk) => { connectorStderr += chunk })
  return new Promise((resolve, reject) => {
    let out = ''
    connector.stdout.on('data', (chunk) => {
      out += chunk
      const match = /http:\/\/127\.0\.0\.1:(\d+)\/mcp 上监听/.exec(out)
      if (match) resolve(`http://127.0.0.1:${match[1]}/mcp`)
    })
    connector.on('exit', (code) => reject(new Error(`假连接器提前退出：${code}\n${connectorStderr}`)))
  })
}

before(async () => {
  as = await startAuthorizationServer(config, { now: clock.now, log: (entry) => asLogs.push(entry) })
  mcpUrl = await startConnector(as.issuer)
  client = new MinimalClient({ clientId: 'jx-platform', clientSecret: secrets.platform, redirectUri: REDIRECT })
  await client.discover(mcpUrl)
})

after(async () => {
  connector?.kill('SIGTERM')
  await as?.close()
  rmSync(scratch, { recursive: true, force: true })
})

/** 走到回跳为止（不换令牌）：返回这一次的 pending、回跳地址和读出来的授权码或错误。 */
async function authorize(options = {}, { user = 'alice', decision = 'allow' } = {}) {
  const pending = client.startAuthorization(options)
  const { location, page } = await client.userAgent(pending, { user, decision })
  assert.equal(page, undefined, '授权页应当正常打开')
  return { pending, location, ...client.readCallback(pending, location) }
}

/** 以假连接器的身份直接问内省端点。 */
async function introspect(token) {
  const response = await postForm(as.metadata().introspection_endpoint, { token }, { authorization: basic('mock-connector', secrets.connector) })
  return response.json()
}

async function injectFault(spec) {
  const response = await postJson(`${as.issuer}/_mock/faults`, spec)
  assert.equal(response.status, 200, JSON.stringify(await response.json()))
}

const connectorLines = () => readFileSync(CONNECTOR_LOG, 'utf8').trim().split('\n').map((line) => JSON.parse(line))

test('发现：不带令牌拿到 401，顺着 resource_metadata 找到受保护资源元数据和授权服务器元数据', async () => {
  const fresh = new MinimalClient({ clientId: 'jx-platform', clientSecret: secrets.platform, redirectUri: REDIRECT })
  const found = await fresh.discover(mcpUrl)
  assert.equal(found.metadataUrl, `${new URL(mcpUrl).origin}/.well-known/oauth-protected-resource/mcp`)
  assert.equal(found.resourceMetadata.resource, mcpUrl)
  assert.deepEqual(found.resourceMetadata.authorization_servers, [as.issuer])
  assert.equal(found.asMetadata.issuer, as.issuer)
  assert.deepEqual(found.asMetadata.code_challenge_methods_supported, ['S256'])
  assert.equal(found.asMetadata.authorization_response_iss_parameter_supported, true)
  assert.equal(typeof found.asMetadata.revocation_endpoint, 'string')
  assert.equal(typeof found.asMetadata.introspection_endpoint, 'string')
  assert.equal('registration_endpoint' in found.asMetadata, false, '不做动态登记')
})

test('允许：回跳带授权码、原样的 state 和 iss；换来的令牌能调 whoami，主体是授权页上选的假用户', async () => {
  const { pending, location, code } = await authorize()
  const callback = new URL(location)
  assert.equal(callback.searchParams.get('iss'), as.issuer)
  assert.equal(callback.searchParams.get('state'), pending.state)
  assert.equal(typeof code, 'string')
  const exchanged = await client.exchange(code, pending)
  assert.equal(exchanged.status, 200)
  assert.equal(exchanged.body.token_type, 'Bearer')
  assert.equal(exchanged.body.expires_in, 3600)
  assert.equal(typeof exchanged.body.refresh_token, 'string')
  const alice = await client.whoami(exchanged.body.access_token)
  assert.equal(alice.status, 200)
  assert.equal(alice.user, 'alice')
  assert.equal(alice.clientId, 'jx-platform')
  assert.equal(alice.tokenFingerprint, fingerprint(exchanged.body.access_token))

  const bob = await client.whoami((await client.connect('bob')).access_token)
  assert.equal(bob.status, 200)
  assert.equal(bob.user, 'bob', '换个假用户就是另一个主体')
  assert.notEqual(bob.tokenFingerprint, alice.tokenFingerprint)
})

test('拒绝：回跳带 access_denied、原样的 state 和 iss，没有授权码', async () => {
  const { location, error } = await authorize({}, { decision: 'deny' })
  assert.equal(error, 'access_denied')
  assert.equal(new URL(location).searchParams.has('code'), false)
})

test('回调地址不对：授权页直接报错、不回跳；换令牌时带了不一样的回调地址也被拒', async () => {
  const near = [`${REDIRECT}/`, `${REDIRECT}?x=1`, 'http://127.0.0.1:10/callback', 'http://localhost:9/callback', 'HTTP://127.0.0.1:9/callback', 'http://127.0.0.1:9/other']
  for (const redirectUri of near) {
    const { page } = await client.userAgent(client.startAuthorization({ redirectUri }))
    assert.equal(page.status, 400, redirectUri)
    assert.equal(page.location, null, `${redirectUri} 不能回跳`)
    assert.ok(page.html.includes('data-mock-oauth-error'), redirectUri)
  }
  const { pending, code } = await authorize()
  const wrong = await client.tokenRequest({ grant_type: 'authorization_code', code, code_verifier: pending.verifier, resource: pending.resource, redirect_uri: `${REDIRECT}/` })
  assert.equal(wrong.status, 400)
  assert.equal(wrong.body.error, 'invalid_grant')
})

test('PKCE 不对：授权请求不带挑战或不用 S256，带着错误回跳；换令牌时校验串不对被拒，授权码也作废', async () => {
  const tampers = [(url) => url.searchParams.delete('code_challenge'), (url) => url.searchParams.set('code_challenge_method', 'plain')]
  for (const tamper of tampers) {
    const pending = client.startAuthorization()
    const url = new URL(pending.url)
    tamper(url)
    const { page } = await client.userAgent({ ...pending, url: url.href })
    assert.equal(page.status, 302)
    assert.equal(client.readCallback(pending, page.location).error, 'invalid_request')
  }
  const { pending, code } = await authorize()
  const wrong = await client.exchange(code, pending, { verifier: pkcePair().verifier })
  assert.equal(wrong.status, 400)
  assert.equal(wrong.body.error, 'invalid_grant')
  assert.equal((await client.exchange(code, pending)).body.error, 'invalid_grant', '试错过一次的授权码不能再用')
})

test('授权码重放：第二次换被拒，第一次换来的访问令牌和刷新令牌都作废', async () => {
  const { pending, code } = await authorize()
  const first = await client.exchange(code, pending)
  assert.equal(first.status, 200)
  assert.equal((await client.whoami(first.body.access_token)).status, 200)
  const replay = await client.exchange(code, pending)
  assert.equal(replay.status, 400)
  assert.equal(replay.body.error, 'invalid_grant')
  const revoked = await client.whoami(first.body.access_token)
  assert.equal(revoked.status, 401)
  assert.equal(challengeParam(revoked.challenge, 'error'), 'invalid_token')
  assert.equal((await client.refresh(first.body.refresh_token)).body.error, 'invalid_grant')
})

test('受众不对：给别的资源的令牌假连接器不认（差一个斜杠也不认）；换令牌、刷新时 resource 和授权时不一样回 invalid_target', async () => {
  for (const resource of [OTHER_RESOURCE, `${mcpUrl}/`]) {
    const { pending, code } = await authorize({ resource })
    const exchanged = await client.exchange(code, pending)
    assert.equal(exchanged.status, 200, resource)
    const reply = await client.whoami(exchanged.body.access_token)
    assert.equal(reply.status, 401, resource)
    assert.equal(challengeParam(reply.challenge, 'error'), 'invalid_token')
  }
  assert.ok(connectorLines().some((line) => line.auth === 'audience'), '假连接器自己核出受众不对')

  const { pending, code } = await authorize()
  const mismatched = await client.exchange(code, pending, { resource: OTHER_RESOURCE })
  assert.equal(mismatched.status, 400)
  assert.equal(mismatched.body.error, 'invalid_target')
  const tokens = await client.connect()
  assert.equal((await client.refresh(tokens.refresh_token, { resource: OTHER_RESOURCE })).body.error, 'invalid_target')
})

test('到期后刷新：访问令牌到期，内省说无效、假连接器回 401；用刷新令牌换来新的一对，新的访问令牌能用', async () => {
  const tokens = await client.connect()
  assert.equal((await client.whoami(tokens.access_token)).status, 200)
  clock.advance(ACCESS_TTL_MS)
  const expired = await client.whoami(tokens.access_token)
  assert.equal(expired.status, 401)
  assert.equal(challengeParam(expired.challenge, 'error'), 'invalid_token')
  assert.deepEqual(await introspect(tokens.access_token), { active: false })
  const refreshed = await client.refresh(tokens.refresh_token)
  assert.equal(refreshed.status, 200)
  assert.notEqual(refreshed.body.access_token, tokens.access_token)
  assert.notEqual(refreshed.body.refresh_token, tokens.refresh_token)
  const reply = await client.whoami(refreshed.body.access_token)
  assert.equal(reply.status, 200)
  assert.equal(reply.user, 'alice', '刷新不换主体')
})

test('刷新令牌轮换与重放：每次刷新都换新的刷新令牌；旧的再用算重放，这一串全部作废', async () => {
  const first = await client.connect()
  const second = (await client.refresh(first.refresh_token)).body
  assert.notEqual(second.refresh_token, first.refresh_token)
  assert.equal((await client.whoami(second.access_token)).status, 200)
  const replay = await client.refresh(first.refresh_token)
  assert.equal(replay.status, 400)
  assert.equal(replay.body.error, 'invalid_grant')
  assert.equal((await client.whoami(second.access_token)).status, 401, '重放以后新的访问令牌也作废')
  assert.equal((await client.refresh(second.refresh_token)).body.error, 'invalid_grant', '新的刷新令牌也作废')
  assert.equal((await client.whoami(first.access_token)).status, 401)
})

test('吊销：访问令牌吊销后内省无效、假连接器回 401；刷新令牌吊销连带这一串；不认识的令牌吊销也回 200', async () => {
  const tokens = await client.connect()
  assert.equal(await client.revoke(tokens.access_token, 'access_token'), 200)
  assert.deepEqual(await introspect(tokens.access_token), { active: false })
  assert.equal((await client.whoami(tokens.access_token)).status, 401)
  const next = (await client.refresh(tokens.refresh_token)).body
  assert.equal((await client.whoami(next.access_token)).status, 200, '只吊销访问令牌时刷新令牌还能用')
  assert.equal(await client.revoke(next.refresh_token, 'refresh_token'), 200)
  assert.deepEqual(await introspect(next.access_token), { active: false })
  assert.equal((await client.whoami(next.access_token)).status, 401)
  assert.equal((await client.refresh(next.refresh_token)).body.error, 'invalid_grant')
  assert.equal(await client.revoke(randomSecret()), 200)
})

test('故障注入：令牌端点和刷新暂时失败能重试；令牌提前失效；内省出错假连接器回 503；刷新被撤销要重新授权；吊销暂时失败', async () => {
  // 令牌端点暂时失败：授权码没被用掉，重试能换。
  const { pending, code } = await authorize()
  await injectFault({ endpoint: 'token', count: 1, status: 503 })
  const failed = await client.exchange(code, pending)
  assert.equal(failed.status, 503)
  assert.equal(failed.body.error, 'temporarily_unavailable')
  const tokens = await client.exchange(code, pending)
  assert.equal(tokens.status, 200, '重试能换')

  // 刷新暂时失败：再试一次就好，刷新令牌没被用掉。
  await injectFault({ refresh: 'unavailable' })
  assert.equal((await client.refresh(tokens.body.refresh_token)).status, 503)
  const refreshed = await client.refresh(tokens.body.refresh_token)
  assert.equal(refreshed.status, 200)

  // 某个令牌提前失效：按指纹作废访问令牌，刷新令牌照样能换。
  const expire = await postJson(`${as.issuer}/_mock/expire`, { fingerprint: fingerprint(refreshed.body.access_token) })
  assert.deepEqual(await expire.json(), { ok: true, type: 'access' })
  assert.equal((await client.whoami(refreshed.body.access_token)).status, 401)
  const again = (await client.refresh(refreshed.body.refresh_token)).body
  assert.equal((await client.whoami(again.access_token)).status, 200)

  // 内省出错：假连接器回 503（暂时核不了），不当成令牌不对；故障用完就恢复。
  await injectFault({ endpoint: 'introspect', count: 1, status: 500 })
  assert.equal((await client.whoami(again.access_token)).status, 503)
  assert.equal((await client.whoami(again.access_token)).status, 200)

  // 刷新被撤销（像上游撤销了授权）：这一串作废，只能重新走一遍授权。
  await injectFault({ refresh: 'invalid_grant' })
  const revoked = await client.refresh(again.refresh_token)
  assert.equal(revoked.status, 400)
  assert.equal(revoked.body.error, 'invalid_grant')
  assert.equal((await client.whoami(again.access_token)).status, 401)
  assert.equal((await client.refresh(again.refresh_token)).body.error, 'invalid_grant')
  const reconnected = await client.connect()
  assert.equal((await client.whoami(reconnected.access_token)).status, 200)

  // 吊销端点暂时失败：重试成功。
  await injectFault({ endpoint: 'revoke' })
  assert.equal(await client.revoke(reconnected.refresh_token), 503)
  assert.equal(await client.revoke(reconnected.refresh_token), 200)
  assert.deepEqual(await (await fetch(`${as.issuer}/_mock/faults`)).json(), { endpoints: {}, refresh: null }, '故障都用完了')
})

test('日志：两边都只记指纹，没有密钥、校验串、state、授权码、令牌的原文；同一个访问令牌两边的指纹对得上', () => {
  const asText = JSON.stringify(asLogs)
  const connectorText = readFileSync(CONNECTOR_LOG, 'utf8')
  const sensitive = [...client.handled, secrets.connector, secrets.other]
  assert.ok(sensitive.length > 50, `经手的敏感值应当不少：${sensitive.length}`)
  for (const value of sensitive) {
    assert.equal(asText.includes(value), false)
    assert.equal(connectorText.includes(value), false)
  }
  const calls = connectorLines().filter((line) => line.auth === 'ok' && line.tool === 'whoami')
  assert.ok(calls.length >= 5, `成功的 whoami 应当不少：${calls.length}`)
  for (const call of calls) {
    assert.ok(asLogs.some((entry) => entry.path === '/token' && entry.accessFingerprint === call.tokenFingerprint && entry.subject === call.subject), call.tokenFingerprint)
  }
})
