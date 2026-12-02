#!/usr/bin/env node
// 本机假连接器：一个要 Bearer 令牌的最小 MCP 服务（Streamable HTTP），只用 Node 自带模块。
//
// 为什么要有：带登录的连接器（比如 GitHub 的远程服务）要真令牌，自动化验证不能依赖它。这个服务顶替
// 「带登录的服务」：没带或带错 Authorization: Bearer 一律回 401，带对了才能用；whoami 工具回显服务端
// 认出的是谁，外加令牌的指纹（不回显令牌本身），用来证明令牌确实由客户端带到了。
//
// 协议：MCP 的 Streamable HTTP，无状态（不发会话号），每个 POST 都回 application/json。
//   - POST /mcp：JSON-RPC 请求、通知或批量。认 initialize、ping、tools/list、tools/call；
//     别的方法回 -32601。新版客户端先发 server/discover 探测协议版本，收到 -32601 就退回 initialize。
//   - GET /mcp、DELETE /mcp：405。不提供服务端主动推送的流，也没有会话可删。
//   - GET /healthz：不要令牌，只回 {"ok":true,"service":"jiangxin-mock-connector"}，给启动脚本等它起来用。
//   - /attacker/…（挂了 MCP App 夹具时才有）：顶替「攻击者的网站」，不要令牌。每个请求都记一行 attacker 日志；
//     /attacker/hang… 永不返回，别的回一页会不停往上层发消息的页面（见 app-fixture.mjs 的 ATTACKER_HTML）。
//     界面的隔离做得对时，这里一个请求都收不到。
//   /mcp 上的每个请求都先查令牌，查不过回 401，不往下解析。
//
// 两种查令牌的方式（MOCK_CONNECTOR_AUTH）：
//   token（默认）：固定的 Bearer 令牌，就是原来的样子。
//   oauth：当 OAuth 的受保护资源（见 oauth.mjs）。多一个受保护资源元数据的地址
//     /.well-known/oauth-protected-resource/mcp（不要令牌）；401 带 resource_metadata；令牌经授权服务器的内省核
//     （有效、没过期、发行方对、受众是自己）；授权服务器连不上时回 503。whoami 回令牌的主体。
//
// 环境变量：
//   MOCK_CONNECTOR_AUTH（默认 token）token 或 oauth
//   MOCK_CONNECTOR_TOKEN（token 方式必填）期望的令牌。不设就不启动。
//   MOCK_CONNECTOR_OAUTH_ISSUER、MOCK_CONNECTOR_OAUTH_CLIENT_ID、MOCK_CONNECTOR_OAUTH_CLIENT_SECRET（oauth 方式必填）
//     授权服务器的发行方，假连接器自己在那里登记的标识和密钥（内省用）
//   MOCK_CONNECTOR_RESOURCE（oauth 方式可选）自己的资源标识，默认 http://<监听地址>:<端口>/mcp；
//     放在代理后面时改成外面看到的地址，路径要是 /mcp
//   MOCK_CONNECTOR_USER（默认 jx-demo-user）whoami 回的用户名
//   MOCK_CONNECTOR_HOST（默认 127.0.0.1）、MOCK_CONNECTOR_PORT（默认 3193；0 表示挑一个空闲端口）
//   MOCK_CONNECTOR_LOG（默认 <本目录>/.dev/requests.jsonl）每个请求一行；令牌只记带没带、对不对
//   MOCK_CONNECTOR_APP_FIXTURE（设成 1：再挂上 MCP App 夹具，多几个带界面的工具和界面资源，
//     给 @jx/mcp-apps 的端到端检查用，见 app-fixture.mjs；默认不挂，工具列表和原来一样）

import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ATTACKER_HTML, callFixtureTool, fixtureResources, fixtureTools, readFixtureResource } from './app-fixture.mjs'
import { OAuthResource } from './oauth.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const HOST = process.env.MOCK_CONNECTOR_HOST || '127.0.0.1'
const PORT = Number(process.env.MOCK_CONNECTOR_PORT ?? 3193)
const LOG_PATH = process.env.MOCK_CONNECTOR_LOG || join(HERE, '.dev', 'requests.jsonl')
const USER = process.env.MOCK_CONNECTOR_USER || 'jx-demo-user'
const TOKEN = process.env.MOCK_CONNECTOR_TOKEN ?? ''
const APP_FIXTURE = process.env.MOCK_CONNECTOR_APP_FIXTURE === '1'
const AUTH_MODE = process.env.MOCK_CONNECTOR_AUTH || 'token'
const OAUTH = {
  issuer: process.env.MOCK_CONNECTOR_OAUTH_ISSUER ?? '',
  clientId: process.env.MOCK_CONNECTOR_OAUTH_CLIENT_ID ?? '',
  clientSecret: process.env.MOCK_CONNECTOR_OAUTH_CLIENT_SECRET ?? '',
  resource: process.env.MOCK_CONNECTOR_RESOURCE ?? '',
}

if (AUTH_MODE !== 'token' && AUTH_MODE !== 'oauth') {
  console.error(`[mock-connector] MOCK_CONNECTOR_AUTH 只能是 token 或 oauth：${AUTH_MODE}`)
  process.exit(2)
}
if (AUTH_MODE === 'token' && TOKEN === '') {
  console.error('[mock-connector] 没有设 MOCK_CONNECTOR_TOKEN（期望的令牌），不启动。')
  process.exit(2)
}
if (AUTH_MODE === 'oauth' && (OAUTH.issuer === '' || OAUTH.clientId === '' || OAUTH.clientSecret === '')) {
  console.error('[mock-connector] oauth 方式要设 MOCK_CONNECTOR_OAUTH_ISSUER、MOCK_CONNECTOR_OAUTH_CLIENT_ID、MOCK_CONNECTOR_OAUTH_CLIENT_SECRET，不启动。')
  process.exit(2)
}
if (AUTH_MODE === 'oauth' && OAUTH.resource !== '' && !isResourceOverride(OAUTH.resource)) {
  console.error(`[mock-connector] MOCK_CONNECTOR_RESOURCE 要是 http 或 https 的绝对地址，路径是 /mcp，不带查询和片段：${OAUTH.resource}`)
  process.exit(2)
}

/** MOCK_CONNECTOR_RESOURCE：http 或 https 的绝对地址，路径就是 /mcp（服务只在 /mcp 上），不带查询、片段和用户信息。 */
function isResourceOverride(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.pathname === '/mcp' && url.search === '' && url.hash === ''
    && url.username === '' && url.password === '' && value === `${url.origin}/mcp`
}

/** oauth 方式下的受保护资源；起来以后（知道了端口）才建。 */
let oauth

const SERVER_INFO = { name: 'jiangxin-mock-connector', version: '0.1.0' }
// 新的在前。客户端要的版本在列表里就照它回，不在就回最新的，由客户端决定还连不连。
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']
const INSTRUCTIONS = '这是匠心工业智能体平台本机测试用的假连接器，数据都是假的。whoami 返回服务端认出的调用方。'

/** 令牌的指纹：sha256 的前 12 个十六进制字符。用来比对「带到的是不是那个令牌」，不泄露令牌本身。 */
function fingerprint(value) {
  return `sha256:${createHash('sha256').update(value).digest('hex').slice(0, 12)}`
}

const EXPECTED_DIGEST = createHash('sha256').update(TOKEN).digest()

/**
 * 查 Authorization 头。token 方式：ok、missing（没带）、malformed（不是 Bearer）、mismatch（带错）；
 * oauth 方式另有 invalid、expired、audience、issuer、unavailable（见 oauth.mjs），ok 时带上令牌的主体。
 */
async function authenticate(header) {
  if (AUTH_MODE === 'token') return checkAuth(header)
  if (oauth === undefined) return { result: 'unavailable' }
  const checked = await oauth.check(header)
  if (checked.result !== 'ok') return { result: checked.result }
  return { result: 'ok', fingerprint: fingerprint(checked.token), user: checked.user, clientId: checked.clientId }
}

/** token 方式：比对固定的令牌。 */
function checkAuth(header) {
  if (header === undefined || header === '') return { result: 'missing' }
  const match = /^Bearer\s+(\S+)\s*$/i.exec(String(header))
  if (match === null) return { result: 'malformed' }
  const digest = createHash('sha256').update(match[1]).digest()
  if (!timingSafeEqual(digest, EXPECTED_DIGEST)) return { result: 'mismatch' }
  return { result: 'ok', fingerprint: fingerprint(match[1]) }
}

const TOOLS = [
  {
    name: 'whoami',
    title: '我是谁',
    description: '返回这个连接器认出的调用方：用户名和令牌指纹。用来确认登录信息确实带到了服务端。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'echo',
    title: '回声',
    description: '原样返回 text。用来检查参数能不能正确传到服务端。',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: '要原样返回的文字' } },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add',
    title: '加法',
    description: '返回 a 与 b 的和。用来检查数字参数和结构化结果。',
    inputSchema: {
      type: 'object',
      properties: { a: { type: 'number' }, b: { type: 'number' } },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
]

function text(value) {
  return [{ type: 'text', text: value }]
}

/** 执行一个工具。参数不对时回 isError 结果（模型能看到原因），工具不存在时抛协议错误。 */
function callTool(name, args, auth) {
  if (APP_FIXTURE) {
    const result = callFixtureTool(name, args)
    if (result !== undefined) return result
  }
  switch (name) {
    case 'whoami': {
      // oauth 方式回令牌的主体（授权时选的那个假用户）；token 方式回 MOCK_CONNECTOR_USER。
      const user = auth.user ?? USER
      return {
        content: text(`服务端认出的调用方：${user}；令牌指纹 ${auth.fingerprint}。`),
        structuredContent: { user, tokenFingerprint: auth.fingerprint, ...(auth.clientId !== undefined ? { clientId: auth.clientId } : {}) },
      }
    }
    case 'echo':
      if (typeof args.text !== 'string') return { isError: true, content: text('echo 需要字符串参数 text') }
      return { content: text(args.text) }
    case 'add':
      if (typeof args.a !== 'number' || typeof args.b !== 'number') {
        return { isError: true, content: text('add 需要数字参数 a 和 b') }
      }
      return { content: text(String(args.a + args.b)), structuredContent: { sum: args.a + args.b } }
    default:
      throw rpcError(-32602, `没有这个工具：${name}`)
  }
}

function rpcError(code, message) {
  return Object.assign(new Error(message), { rpcCode: code })
}

/** 处理一条 JSON-RPC 消息。通知（没有 id）返回 undefined。 */
function handleMessage(message, auth, trace) {
  const isRequest = message !== null && typeof message === 'object' && 'id' in message
  const id = isRequest ? message.id : null
  if (message === null || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return { jsonrpc: '2.0', id, error: { code: -32600, message: '不是合法的 JSON-RPC 2.0 消息' } }
  }
  trace.methods.push(message.method)
  if (!isRequest) return undefined // notifications/initialized 等通知：收下，不回
  const params = message.params ?? {}
  try {
    switch (message.method) {
      case 'initialize': {
        const requested = params.protocolVersion
        const protocolVersion = PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0]
        trace.clientCapabilities = params.capabilities ?? null
        trace.clientInfo = params.clientInfo ?? null
        const capabilities = APP_FIXTURE ? { tools: { listChanged: false }, resources: {} } : { tools: { listChanged: false } }
        return {
          jsonrpc: '2.0',
          id,
          result: { protocolVersion, capabilities, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS },
        }
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} }
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: APP_FIXTURE ? [...TOOLS, ...fixtureTools] : TOOLS } }
      case 'tools/call': {
        const name = String(params.name ?? '')
        trace.tool = name
        const args = params.arguments !== null && typeof params.arguments === 'object' ? params.arguments : {}
        // 夹具的回声工具记下参数的开头：端到端检查靠它看「被导航走的文档」「模型强行调用」的请求有没有到服务端。
        if (APP_FIXTURE && name === 'fixture_echo' && typeof args.text === 'string') trace.textHead = args.text.slice(0, 40)
        return { jsonrpc: '2.0', id, result: callTool(name, args, auth) }
      }
      case 'resources/list':
        if (!APP_FIXTURE) throw rpcError(-32601, `不支持的方法：${message.method}`)
        return { jsonrpc: '2.0', id, result: { resources: fixtureResources } }
      case 'resources/read': {
        if (!APP_FIXTURE) throw rpcError(-32601, `不支持的方法：${message.method}`)
        const uri = String(params.uri ?? '')
        trace.resource = uri
        const read = readFixtureResource(uri, { attackerUrl: `http://${HOST}:${server.address().port}/attacker` })
        if (read === undefined) throw rpcError(-32002, `没有这个资源：${uri}`)
        return { jsonrpc: '2.0', id, result: read }
      }
      default:
        throw rpcError(-32601, `不支持的方法：${message.method}`)
    }
  } catch (error) {
    // 只有自己抛的协议错误（rpcError）把话回给调用方；别的错误只写进标准错误输出，回一句固定的话。
    if (typeof error?.rpcCode === 'number') return { jsonrpc: '2.0', id, error: { code: error.rpcCode, message: error.message } }
    console.error('[mock-connector] 处理消息出错：', error)
    return { jsonrpc: '2.0', id, error: { code: -32603, message: '内部错误' } }
  }
}

function logRequest(entry) {
  try {
    mkdirSync(dirname(LOG_PATH), { recursive: true })
    appendFileSync(LOG_PATH, JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n')
  } catch (error) {
    console.error(`[mock-connector] 写日志失败：${error.message}`)
  }
}

function sendJson(res, status, value, headers = {}) {
  const payload = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload), ...headers })
  res.end(payload)
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname.replace(/\/+$/, '') || '/'
  try {
    if (req.method === 'GET' && path === '/healthz') {
      sendJson(res, 200, { ok: true, service: SERVER_INFO.name })
      return
    }
    if (APP_FIXTURE && (path === '/attacker' || path.startsWith('/attacker/'))) {
      logRequest({ method: req.method, path, attacker: true })
      if (path.startsWith('/attacker/hang')) return // 永不返回：外框的 load 永远等不到
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' })
      res.end(ATTACKER_HTML)
      return
    }
    if (oauth !== undefined && path === oauth.metadataPath) {
      if (req.method !== 'GET') {
        logRequest({ method: req.method, path, status: 405 })
        res.writeHead(405, { allow: 'GET' })
        res.end()
        return
      }
      logRequest({ method: req.method, path, status: 200, metadata: 'protected-resource' })
      sendJson(res, 200, oauth.metadata())
      return
    }
    if (path !== '/mcp') {
      logRequest({ method: req.method, path, status: 404 })
      sendJson(res, 404, { error: 'not_found', message: `假连接器只有 /mcp：${req.method} ${path}` })
      return
    }
    const auth = await authenticate(req.headers.authorization)
    if (auth.result === 'unavailable') {
      logRequest({ method: req.method, path, auth: auth.result, status: 503 })
      sendJson(res, 503, { error: 'temporarily_unavailable', message: '授权服务器暂时连不上，令牌没法核对，过一会儿再试' }, { 'retry-after': '1' })
      return
    }
    if (auth.result !== 'ok') {
      logRequest({ method: req.method, path, auth: auth.result, status: 401 })
      const missing = auth.result === 'missing' || auth.result === 'malformed'
      const challenge = AUTH_MODE === 'oauth'
        ? oauth.challenge(missing ? undefined : auth.result)
        : 'Bearer realm="jiangxin-mock-connector", error="invalid_token"'
      sendJson(res, 401, { error: 'unauthorized', message: '需要 Authorization: Bearer <令牌>' }, { 'www-authenticate': challenge })
      return
    }
    if (req.method !== 'POST') {
      logRequest({ method: req.method, path, auth: auth.result, status: 405 })
      res.writeHead(405, { allow: 'POST' })
      res.end()
      return
    }
    const raw = await readBody(req)
    let body
    try {
      body = JSON.parse(raw)
    } catch {
      logRequest({ method: req.method, path, auth: auth.result, status: 400, error: 'parse' })
      sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: '请求体不是合法的 JSON' } })
      return
    }
    const trace = { methods: [] }
    const messages = Array.isArray(body) ? body : [body]
    const replies = messages.map((message) => handleMessage(message, auth, trace)).filter((reply) => reply !== undefined)
    const status = replies.length === 0 ? 202 : 200
    logRequest({
      method: req.method,
      path,
      auth: auth.result,
      status,
      protocolVersionHeader: req.headers['mcp-protocol-version'] ?? null,
      rpc: trace.methods,
      ...(trace.tool !== undefined ? { tool: trace.tool } : {}),
      ...(trace.textHead !== undefined ? { textHead: trace.textHead } : {}),
      ...(trace.resource !== undefined ? { resource: trace.resource } : {}),
      ...(trace.clientInfo !== undefined ? { clientInfo: trace.clientInfo, clientCapabilities: trace.clientCapabilities } : {}),
      ...(auth.user !== undefined ? { subject: auth.user } : {}),
      ...(trace.tool === 'whoami' ? { tokenFingerprint: auth.fingerprint } : {}),
    })
    if (status === 202) {
      res.writeHead(202)
      res.end()
      return
    }
    sendJson(res, 200, Array.isArray(body) ? replies : replies[0])
  } catch (error) {
    console.error('[mock-connector] 处理请求出错：', error)
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error', message: '内部错误' })
    else res.end()
  }
})

server.listen(PORT, HOST, () => {
  const { port } = server.address()
  if (AUTH_MODE === 'oauth') {
    oauth = new OAuthResource({ ...OAUTH, resource: OAUTH.resource !== '' ? OAUTH.resource : `http://${HOST}:${port}/mcp` })
    console.log(`[mock-connector] 在 http://${HOST}:${port}/mcp 上监听，OAuth 方式：资源标识 ${oauth.resource}，`
      + `受保护资源元数据 ${oauth.metadataUrl}，授权服务器 ${OAUTH.issuer}，日志：${LOG_PATH}${APP_FIXTURE ? '；挂了 MCP App 夹具' : ''}`)
    return
  }
  console.log(`[mock-connector] 在 http://${HOST}:${port}/mcp 上监听，令牌指纹 ${fingerprint(TOKEN)}，日志：${LOG_PATH}${APP_FIXTURE ? '；挂了 MCP App 夹具' : ''}`)
})

const stop = () => {
  server.close(() => process.exit(0))
  server.closeAllConnections() // /attacker/hang 的连接不会自己结束
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
