// 假连接器的测试：起一个真进程（随机端口），用 HTTP 直接发 JSON-RPC。
// 跑法：node --test tools/mock-connector/test/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs')
const TOKEN = randomBytes(18).toString('base64url')
const scratch = mkdtempSync(join(tmpdir(), 'jx-mock-connector-'))
const LOG = join(scratch, 'requests.jsonl')
let child
let base

before(async () => {
  child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, MOCK_CONNECTOR_TOKEN: TOKEN, MOCK_CONNECTOR_PORT: '0', MOCK_CONNECTOR_LOG: LOG, MOCK_CONNECTOR_USER: 'tester' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  base = await new Promise((resolve, reject) => {
    let out = ''
    child.stdout.on('data', (chunk) => {
      out += chunk
      const match = /http:\/\/127\.0\.0\.1:(\d+)\/mcp/.exec(out)
      if (match) resolve(`http://127.0.0.1:${match[1]}/mcp`)
    })
    child.on('exit', (code) => reject(new Error(`假连接器提前退出：${code}`)))
  })
})

after(() => {
  child?.kill('SIGTERM')
  rmSync(scratch, { recursive: true, force: true })
})

// token 传 null 表示不带 Authorization 头。
const rpc = (body, token = TOKEN) =>
  fetch(base, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  })

test('没带令牌、带错令牌、不是 Bearer：都回 401', async () => {
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '0' } } }
  assert.equal((await rpc(init, null)).status, 401)
  const wrong = await rpc(init, 'not-the-token')
  assert.equal(wrong.status, 401)
  assert.match(wrong.headers.get('www-authenticate') ?? '', /^Bearer /)
  const basic = await fetch(base, { method: 'POST', headers: { authorization: 'Basic abc', 'content-type': 'application/json' }, body: '{}' })
  assert.equal(basic.status, 401)
})

test('带对令牌：initialize、通知、tools/list、whoami', async () => {
  const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } })
  assert.equal(init.status, 200)
  const initBody = await init.json()
  assert.equal(initBody.result.protocolVersion, '2025-06-18')
  assert.deepEqual(initBody.result.capabilities, { tools: { listChanged: false } })

  const notified = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })
  assert.equal(notified.status, 202)

  const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
  assert.deepEqual(list.result.tools.map((tool) => tool.name), ['whoami', 'echo', 'add'])

  const who = await (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'whoami', arguments: {} } })).json()
  const expected = `sha256:${createHash('sha256').update(TOKEN).digest('hex').slice(0, 12)}`
  assert.equal(who.result.structuredContent.tokenFingerprint, expected)
  assert.equal(who.result.structuredContent.user, 'tester')
  assert.ok(!JSON.stringify(who).includes(TOKEN), 'whoami 不能回显令牌本身')
})

test('不认的方法回 -32601（新版客户端据此退回 initialize），不认的工具回 -32602', async () => {
  const discover = await (await rpc({ jsonrpc: '2.0', id: 9, method: 'server/discover', params: {} })).json()
  assert.equal(discover.error.code, -32601)
  const unknown = await (await rpc({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'nope', arguments: {} } })).json()
  assert.equal(unknown.error.code, -32602)
  const bad = await (await rpc({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'add', arguments: { a: 1 } } })).json()
  assert.equal(bad.result.isError, true)
})

test('GET /mcp 回 405，/healthz 不要令牌', async () => {
  const get = await fetch(base, { headers: { authorization: `Bearer ${TOKEN}`, accept: 'text/event-stream' } })
  assert.equal(get.status, 405)
  const health = await fetch(base.replace(/\/mcp$/, '/healthz'))
  assert.deepEqual(await health.json(), { ok: true, service: 'jiangxin-mock-connector' })
})

test('日志里不出现令牌', () => {
  const log = readFileSync(LOG, 'utf8')
  assert.ok(log.length > 0)
  assert.ok(!log.includes(TOKEN))
  assert.match(log, /"auth":"missing"/)
  assert.match(log, /"auth":"mismatch"/)
})
