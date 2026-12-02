// 假授权服务器的状态（grants.mjs）：授权码、轮换、重放、吊销、内省。用假时钟，不起服务。
// 跑法：node --test tools/mock-oauth/test/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GrantStore, OAuthError, fingerprint, isCodeVerifier, isS256Challenge, s256, safeEqual } from '../grants.mjs'
import { fakeClock, pkcePair, REDIRECT } from './helpers.mjs'

const RESOURCE = 'http://127.0.0.1:3193/mcp'
const ISSUER = 'http://127.0.0.1:3194'

function setup() {
  const clock = fakeClock()
  const store = new GrantStore({ now: clock.now, ttl: { access: 60, refresh: 600, code: 30 } })
  store.issuer = ISSUER
  return { clock, store }
}

function code(store, extra = {}) {
  const pkce = pkcePair()
  const value = store.issueCode({ clientId: 'jx-platform', redirectUri: REDIRECT, codeChallenge: pkce.challenge, resource: RESOURCE, scope: '', subject: 'alice', ...extra })
  return { code: value, ...pkce }
}

/** 断言抛的是某个 OAuth 错误码。 */
function rejects(fn, error) {
  assert.throws(fn, (thrown) => thrown instanceof OAuthError && thrown.error === error, `应当是 ${error}`)
}

test('PKCE 和比较：校验串的写法、S256 挑战的写法、定长比较', () => {
  const { verifier, challenge } = pkcePair()
  assert.equal(isCodeVerifier(verifier), true)
  assert.equal(isCodeVerifier('short'), false)
  assert.equal(isCodeVerifier(`${verifier}!`), false)
  assert.equal(isS256Challenge(challenge), true)
  assert.equal(isS256Challenge(`${challenge}=`), false)
  assert.equal(s256(verifier), challenge)
  assert.equal(safeEqual('a', 'a'), true)
  assert.equal(safeEqual('a', 'ab'), false)
  assert.equal(safeEqual('a', undefined), false)
  assert.match(fingerprint('x'), /^sha256:[0-9a-f]{12}$/)
})

test('授权码换令牌：令牌响应、内省的内容；刷新令牌和授权码内省都是 active: false', () => {
  const { store } = setup()
  const issued = code(store)
  const { response, subject } = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE })
  assert.equal(subject, 'alice')
  assert.equal(response.token_type, 'Bearer')
  assert.equal(response.expires_in, 60)
  assert.equal(typeof response.refresh_token, 'string')
  assert.equal('scope' in response, false, '没有 scope 时不写')
  const info = store.introspect(response.access_token, {})
  assert.equal(info.active, true)
  assert.equal(info.sub, 'alice')
  assert.equal(info.aud, RESOURCE)
  assert.equal(info.iss, ISSUER)
  assert.equal(info.client_id, 'jx-platform')
  assert.equal(info.token_type, 'Bearer')
  assert.equal(info.exp - info.iat, 60)
  assert.deepEqual(store.introspect(response.refresh_token, {}), { active: false })
  assert.deepEqual(store.introspect(issued.code, {}), { active: false })
  assert.deepEqual(store.introspect('nope', {}), { active: false })
})

test('授权码：别的客户端拿来换被拒且不作废；过期被拒；带了回调地址就要逐字相同', () => {
  const { clock, store } = setup()
  const first = code(store)
  rejects(() => store.redeemCode({ code: first.code, clientId: 'other-client', codeVerifier: first.verifier, resource: RESOURCE }), 'invalid_grant')
  assert.equal(store.redeemCode({ code: first.code, clientId: 'jx-platform', codeVerifier: first.verifier, resource: RESOURCE, redirectUri: REDIRECT }).subject, 'alice',
    '别的客户端拿去试过以后，原来的客户端照样能换；带的回调地址相同也行')

  const late = code(store)
  clock.advance(30_000)
  rejects(() => store.redeemCode({ code: late.code, clientId: 'jx-platform', codeVerifier: late.verifier, resource: RESOURCE }), 'invalid_grant')

  const wrongRedirect = code(store)
  rejects(() => store.redeemCode({ code: wrongRedirect.code, clientId: 'jx-platform', codeVerifier: wrongRedirect.verifier, resource: RESOURCE, redirectUri: `${REDIRECT}/` }), 'invalid_grant')
})

test('授权码：PKCE 不对被拒，试过一次就作废；resource 和授权时不一样回 invalid_target', () => {
  const { store } = setup()
  const issued = code(store)
  rejects(() => store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: pkcePair().verifier, resource: RESOURCE }), 'invalid_grant')
  rejects(() => store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }), 'invalid_grant')

  const malformed = code(store)
  rejects(() => store.redeemCode({ code: malformed.code, clientId: 'jx-platform', codeVerifier: 'too-short', resource: RESOURCE }), 'invalid_grant')

  const target = code(store)
  rejects(() => store.redeemCode({ code: target.code, clientId: 'jx-platform', codeVerifier: target.verifier, resource: `${RESOURCE}/` }), 'invalid_target')
})

test('授权码重放：第二次换被拒，第一次换来的令牌全部吊销', () => {
  const { store } = setup()
  const issued = code(store)
  const { response } = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE })
  assert.equal(store.introspect(response.access_token, {}).active, true)
  rejects(() => store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }), 'invalid_grant')
  assert.equal(store.introspect(response.access_token, {}).active, false)
  rejects(() => store.refresh({ refreshToken: response.refresh_token, clientId: 'jx-platform', resource: RESOURCE }), 'invalid_grant')
})

test('刷新：换来新的访问令牌和新的刷新令牌；旧的刷新令牌再用算重放，整串吊销（含新的）', () => {
  const { store } = setup()
  const issued = code(store)
  const first = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  const second = store.refresh({ refreshToken: first.refresh_token, clientId: 'jx-platform', resource: RESOURCE }).response
  assert.notEqual(second.access_token, first.access_token)
  assert.notEqual(second.refresh_token, first.refresh_token)
  assert.equal(store.introspect(first.access_token, {}).active, true, '刷新不吊销还没过期的旧访问令牌')
  assert.equal(store.introspect(second.access_token, {}).active, true)

  rejects(() => store.refresh({ refreshToken: first.refresh_token, clientId: 'jx-platform', resource: RESOURCE }), 'invalid_grant')
  assert.equal(store.introspect(second.access_token, {}).active, false, '重放以后新的访问令牌也作废')
  assert.equal(store.introspect(first.access_token, {}).active, false)
  rejects(() => store.refresh({ refreshToken: second.refresh_token, clientId: 'jx-platform', resource: RESOURCE }), 'invalid_grant')
})

test('刷新：别的客户端被拒（不吊销）；resource 不一样回 invalid_target；scope 只能收窄；过期被拒', () => {
  const { clock, store } = setup()
  const issued = code(store, { scope: 'read write' })
  const tokens = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  assert.equal(tokens.scope, 'read write')
  rejects(() => store.refresh({ refreshToken: tokens.refresh_token, clientId: 'other-client', resource: RESOURCE }), 'invalid_grant')
  rejects(() => store.refresh({ refreshToken: tokens.refresh_token, clientId: 'jx-platform', resource: 'http://127.0.0.1:9/other' }), 'invalid_target')
  rejects(() => store.refresh({ refreshToken: tokens.refresh_token, clientId: 'jx-platform', resource: RESOURCE, scope: 'read admin' }), 'invalid_scope')
  const narrowed = store.refresh({ refreshToken: tokens.refresh_token, clientId: 'jx-platform', resource: RESOURCE, scope: 'read' }).response
  assert.equal(narrowed.scope, 'read')
  clock.advance(600_000)
  rejects(() => store.refresh({ refreshToken: narrowed.refresh_token, clientId: 'jx-platform', resource: RESOURCE }), 'invalid_grant')
})

test('到期：访问令牌过了时长内省就是 active: false', () => {
  const { clock, store } = setup()
  const issued = code(store)
  const tokens = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  clock.advance(59_999)
  assert.equal(store.introspect(tokens.access_token, {}).active, true)
  clock.advance(1)
  assert.equal(store.introspect(tokens.access_token, {}).active, false)
})

test('吊销：访问令牌只吊销它自己；刷新令牌连带整串；不认识的算成功；别的客户端的拒绝', () => {
  const { store } = setup()
  const issued = code(store)
  const tokens = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  rejects(() => store.revoke({ token: tokens.access_token, clientId: 'other-client' }), 'invalid_grant')
  assert.equal(store.revoke({ token: 'unknown', clientId: 'jx-platform' }), 'none')
  assert.equal(store.revoke({ token: tokens.access_token, clientId: 'jx-platform' }), 'access')
  assert.equal(store.introspect(tokens.access_token, {}).active, false)
  const next = store.refresh({ refreshToken: tokens.refresh_token, clientId: 'jx-platform', resource: RESOURCE }).response
  assert.equal(store.revoke({ token: next.refresh_token, clientId: 'jx-platform' }), 'refresh')
  assert.equal(store.introspect(next.access_token, {}).active, false, '吊销刷新令牌连带同一串的访问令牌')
})

test('内省：受保护资源登记了资源标识时，只认受众是它的令牌', () => {
  const { store } = setup()
  const issued = code(store)
  const tokens = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  assert.equal(store.introspect(tokens.access_token, { resource: RESOURCE }).active, true)
  assert.deepEqual(store.introspect(tokens.access_token, { resource: 'http://127.0.0.1:9/other' }), { active: false })
})

test('故障注入用的提前失效：按指纹让令牌现在就过期；不认识的指纹返回 undefined', () => {
  const { store } = setup()
  const issued = code(store)
  const tokens = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  assert.equal(store.expire(fingerprint(tokens.access_token)), 'access')
  assert.equal(store.introspect(tokens.access_token, {}).active, false)
  assert.equal(store.expire(fingerprint(tokens.refresh_token)), 'refresh')
  rejects(() => store.refresh({ refreshToken: tokens.refresh_token, clientId: 'jx-platform', resource: RESOURCE }), 'invalid_grant')
  assert.equal(store.expire('sha256:000000000000'), undefined)
})

test('清理：早就过期的授权码和令牌会被清掉', () => {
  const { clock, store } = setup()
  const issued = code(store)
  const tokens = store.redeemCode({ code: issued.code, clientId: 'jx-platform', codeVerifier: issued.verifier, resource: RESOURCE }).response
  code(store)
  assert.equal(store.codes.size, 2)
  assert.equal(store.tokens.size, 2)
  clock.advance(60_000)
  store.sweep()
  assert.equal(store.codes.size, 0, '授权码过期再过一个时长就清掉')
  assert.equal(store.tokens.size, 2, '令牌还没到清理的时候')
  clock.advance(1200_000)
  store.sweep()
  assert.equal(store.tokens.size, 0)
  assert.deepEqual(store.introspect(tokens.access_token, {}), { active: false })
})
