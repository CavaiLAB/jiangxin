// 测试共用的小工具：假时钟、随机密钥、PKCE、配置、表单与 Basic 认证。
import { createHash, randomBytes } from 'node:crypto'
import { loadConfig } from '../config.mjs'

/** 假时钟：从一个固定时刻开始，只在 advance 时往前走。 */
export function fakeClock(start = Date.UTC(2026, 11, 2, 8, 0, 0)) {
  let value = start
  return { now: () => value, advance: (ms) => { value += ms } }
}

export const randomSecret = () => randomBytes(18).toString('base64url')

/** 一对 PKCE 的校验串和 S256 挑战。 */
export function pkcePair() {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier, 'ascii').digest('base64url') }
}

export const REDIRECT = 'http://127.0.0.1:9/callback'

/**
 * 测试用的配置：一个平台客户端、一个第二客户端、一个受保护资源（不绑资源标识）、两个假用户，端口 0。
 * @param {object} [overrides] 直接覆盖 loadConfig 读出来的结果
 */
export function testConfig(overrides = {}) {
  const secrets = { platform: randomSecret(), other: randomSecret(), connector: randomSecret() }
  const file = {
    clients: [
      { id: 'jx-platform', secret: secrets.platform, redirectUris: [REDIRECT, 'https://platform.example.test/oauth/callback?tenant=demo'], name: '匠心平台（测试）' },
      { id: 'other-client', secret: secrets.other, redirectUris: ['http://127.0.0.1:9/other'] },
    ],
    resourceServers: [{ id: 'mock-connector', secret: secrets.connector }],
  }
  const config = loadConfig({ MOCK_OAUTH_CONFIG: 'test.json', MOCK_OAUTH_PORT: '0' }, () => JSON.stringify(file))
  return { config: { ...config, ...overrides }, secrets }
}

export const basic = (id, secret) => `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}`

/** 发一个表单 POST。 */
export function postForm(url, fields, headers = {}) {
  const body = new URLSearchParams()
  for (const [key, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined) body.append(key, item)
  }
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: body.toString(), redirect: 'manual' })
}

/** 发一个管理用的 JSON POST（故障注入）。 */
export function postJson(url, value) {
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) })
}

/** 授权页里这一次授权的编号（隐藏字段 txn）。 */
export function txnOf(html) {
  const match = /name="txn" value="([^"]+)"/.exec(html)
  return match === null ? undefined : match[1]
}
