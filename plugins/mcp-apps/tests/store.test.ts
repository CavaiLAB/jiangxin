/** 截下的完整结果、限流、凭据模板、日志脱敏、界面文档的提取、配置校验。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateConfig } from '../src/host/config.ts'
import { RateLimiter } from '../src/host/rate-limit.ts'
import { redactSecrets } from '../src/host/redact.ts'
import { ResultStore, toCallToolResult } from '../src/host/results.ts'
import { assertTemplateSyntax, credentialRefsIn, resolveTemplates } from '../src/host/templates.ts'
import { isAppMimeType, listedResourceMeta, pickViewContent } from '../src/host/view-content.ts'
import { config } from './helpers.ts'

const result = (text: string, structured?: Record<string, unknown>) => ({ content: [{ type: 'text', text }], ...(structured === undefined ? {} : { structuredContent: structured }) })

test('完整结果：按调用编号存，工具名要对得上；条数有上限，挤掉最早的', () => {
  let now = 0
  const store = new ResultStore({ maxEntries: 2, ttlMs: 1000, maxEntryBytes: 1000, now: () => now })
  assert.equal(store.put('c1', 'mcp__t__show', result('一', { a: 1 })), true)
  assert.deepEqual(store.get('c1', 'mcp__t__show'), { content: [{ type: 'text', text: '一' }], structuredContent: { a: 1 } })
  assert.equal(store.get('c1', 'mcp__t__other'), undefined)
  store.put('c2', 'mcp__t__show', result('二'))
  store.put('c3', 'mcp__t__show', result('三'))
  assert.equal(store.size, 2)
  assert.equal(store.get('c1', 'mcp__t__show'), undefined)
  assert.ok(store.get('c3', 'mcp__t__show'))
  now = 1000
  assert.equal(store.get('c3', 'mcp__t__show'), undefined, '过期的当作没有')
  assert.equal(store.size, 0)
})

test('完整结果：太大的、不像 MCP 结果的不存；只留 content 和对象形的 structuredContent', () => {
  const store = new ResultStore({ maxEntries: 10, ttlMs: 1000, maxEntryBytes: 100 })
  assert.equal(store.put('big', 't', result('x'.repeat(200))), false)
  assert.equal(store.put('odd', 't', 'not a result'), false)
  assert.deepEqual(toCallToolResult({ content: [], structuredContent: [1, 2], isError: true, _meta: { a: 1 } }), { content: [] })
})

test('限流：桶满了拒绝，按时间补回来', () => {
  let now = 0
  const limiter = new RateLimiter({ perMinute: 2, now: () => now })
  assert.equal(limiter.take('a'), true)
  assert.equal(limiter.take('a'), true)
  assert.equal(limiter.take('a'), false)
  assert.equal(limiter.take('b'), true, '每个键一个桶')
  now = 30_000
  assert.equal(limiter.take('a'), true)
  assert.equal(limiter.take('a'), false)
})

test('凭据模板：只认 ${credential:<引用名>}，缺一个就整体不展开', async () => {
  assert.deepEqual(credentialRefsIn('Bearer ${credential:A} ${credential:B_2}'), ['A', 'B_2'])
  assert.throws(() => assertTemplateSyntax('Bearer ${env:HOME}', 'headers.Authorization'), /不是凭据模板/)
  assert.throws(() => assertTemplateSyntax('${credential:1BAD}', 'url'), /不是凭据模板/)
  assertTemplateSyntax('plain', 'url')
  const values: Record<string, string> = { A: 'token-a' }
  const missing = await resolveTemplates('https://x.test/mcp', { Authorization: 'Bearer ${credential:A}', 'X-B': '${credential:B}' }, async ref => values[ref])
  assert.deepEqual(missing, { ok: false, missing: ['B'] })
  const ok = await resolveTemplates('https://x.test/${credential:A}/mcp', { Authorization: 'Bearer ${credential:A}' }, async ref => values[ref])
  assert.deepEqual(ok, { ok: true, url: 'https://x.test/token-a/mcp', headers: { Authorization: 'Bearer token-a' }, secrets: ['token-a'] })
  const empty = await resolveTemplates('https://x.test', { Authorization: '${credential:A}' }, async () => '')
  assert.equal(empty.ok, false, '空字符串也算没有')
})

test('日志脱敏：值本身和 URL 编码以后的写法都抹掉，太短的不动', () => {
  const value = 'abc/def+ghi='
  assert.equal(redactSecrets(`token ${value} in ${encodeURIComponent(value)}`, [value]), 'token [已隐去] in [已隐去]')
  assert.equal(redactSecrets('a b c', ['a']), 'a b c')
})

test('界面文档：地址、MIME 类型、大小、编码都要对', () => {
  const html = '<p>界面</p>'
  const ok = pickViewContent({ contents: [{ uri: 'ui://a', mimeType: 'text/html; profile=mcp-app', text: html, _meta: { ui: {} } }] }, 'ui://a', 100)
  assert.deepEqual(ok, { ok: true, html, bytes: Buffer.byteLength(html), meta: { ui: {} } })
  const blob = pickViewContent({ contents: [{ uri: 'ui://a', mimeType: 'text/html;profile=mcp-app', blob: Buffer.from(html).toString('base64') }] }, 'ui://a', 100)
  assert.equal(blob.ok && blob.html, html)
  assert.deepEqual(pickViewContent({ contents: [{ uri: 'ui://b', mimeType: 'text/html;profile=mcp-app', text: html }] }, 'ui://a', 100), { ok: false, problem: 'missing' })
  assert.deepEqual(pickViewContent({ contents: [{ uri: 'ui://a', mimeType: 'text/html', text: html }] }, 'ui://a', 100), { ok: false, problem: 'mime' })
  assert.deepEqual(pickViewContent({ contents: [{ uri: 'ui://a', mimeType: 'text/html;profile=mcp-app', text: 'x'.repeat(101) }] }, 'ui://a', 100), { ok: false, problem: 'too-large' })
  assert.deepEqual(pickViewContent({ contents: [{ uri: 'ui://a', mimeType: 'text/html;profile=mcp-app', blob: Buffer.from([0xff, 0xfe]).toString('base64') }] }, 'ui://a', 100), { ok: false, problem: 'encoding' })
  assert.deepEqual(pickViewContent({ contents: [{ uri: 'ui://a', mimeType: 'text/html;profile=mcp-app' }] }, 'ui://a', 100), { ok: false, problem: 'encoding' })
  assert.equal(isAppMimeType('TEXT/HTML;PROFILE=MCP-APP'), true)
  assert.deepEqual(listedResourceMeta({ resources: [{ uri: 'ui://a', _meta: { ui: { prefersBorder: true } } }] }, 'ui://a'), { ui: { prefersBorder: true } })
})

test('配置：服务名、地址、请求头、模板、放行和禁止名单、三类允许名单都查', () => {
  const good = config({
    servers: { excalidraw: { url: 'http://127.0.0.1:3001/mcp', appToolDeny: ['export_to_excalidraw'], appToolAllow: ['read_me'] } },
    allowedDomains: ['https://esm.sh/'],
    allowedFrameDomains: ['https://embed.test'],
  })
  assert.deepEqual(validateConfig(good), { allowlist: { domains: ['https://esm.sh'], frameDomains: ['https://embed.test'], baseUriDomains: [] } })
  assert.deepEqual(good.servers.excalidraw?.appToolAllow, ['read_me'])
  assert.deepEqual(config({ servers: { a: { url: 'https://a.test' } } }).servers.a?.appToolAllow, [], '放行名单缺省为空')
  assert.equal(good.limits.maxCallResultBytes, 5 * 1024 * 1024)
  assert.equal(good.limits.maxViewResources, 32)
  assert.equal(good.servers.excalidraw?.startupTimeoutMs, 20_000)
  assert.equal(good.logToStderr, true)
  assert.deepEqual(good.panel, { autoOpen: true }, '右栏页签缺省自动打开')
  assert.deepEqual(config({ panel: { autoOpen: false } }).panel, { autoOpen: false })
  for (const [input, pattern] of [
    [{ servers: { 'bad name': { url: 'https://a.test' } } }, /服务名只能用/],
    [{ servers: { t__x: { url: 'https://a.test' } } }, /不能有连着的两个下划线，也不能以下划线结尾/],
    [{ servers: { t_: { url: 'https://a.test' } } }, /不能有连着的两个下划线，也不能以下划线结尾/],
    [{ servers: { a: { url: 'ftp://a.test' } } }, /只认 http 和 https/],
    [{ servers: { a: { url: 'https://u:p@a.test' } } }, /不能带用户名和密码/],
    [{ servers: { a: { url: 'not a url' } } }, /不是合法的地址/],
    [{ servers: { a: { url: 'https://a.test', headers: { 'Bad Header': 'x' } } } }, /名字 "Bad Header" 不合格/],
    [{ servers: { a: { url: 'https://a.test', headers: { Authorization: 'Bearer ${TOKEN}' } } } }, /不是凭据模板/],
    [{ servers: { a: { url: 'https://a.test', appToolDeny: ['bad tool!'] } } }, /appToolDeny 里的 "bad tool!" 不是合格的工具名/],
    [{ servers: { a: { url: 'https://a.test', appToolAllow: ['bad\ntool'] } } }, /appToolAllow 里的 "bad\\ntool" 不是合格的工具名/],
    [{ allowedDomains: ['https://esm.sh/x'] }, /allowedDomains 里这些写法不合格/],
    [{ allowedFrameDomains: ['https://a.test/x'] }, /allowedFrameDomains 里这些写法不合格/],
    [{ allowedBaseUriDomains: ['*'] }, /allowedBaseUriDomains 里这些写法不合格/],
  ] as const) {
    assert.throws(() => validateConfig(config(input)), pattern)
  }
})
