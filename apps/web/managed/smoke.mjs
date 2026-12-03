// 在构建好的托管镜像里运行，只使用测试目录服务。入口和会话预设与部署相同。
// 实例前后起三次，状态目录（/state）一直留着，和实例以后被重新拉起时一样：
//   1. 新实例：开放的模型、开放模型的变更、设置服务（读、写、写完读回来；没有 MCP 服务器的管理，权限的默认值改不了）、
//      会话预设（都用得了，自动压缩的参数是 distribution/scripts/preset-rows.mjs 里那三个数）、平台模型的一轮对话；
//   2. 配置档自己那层补丁里加一条别的路由（背后是这里起的一个假上游）：选它的对话被挡下，
//      假上游一次请求都没收到；平台的模型照常；刚才存的设置还在；
//   3. 同一层里换成一条和平台同名的路由：实例照常起来，选哪条路由的对话都被挡下。
// 起实例之前先核对 host.yml 里照抄的 permission 这一行和 DSH 自带的一样，presets.yml 里三个预设带着压缩的参数。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { createServer, request } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'

const publicHost = 'workspace.example.test'
const address = Object.values(networkInterfaces()).flat().find(a => a?.family === 'IPv4' && !a.internal).address
const key = 'managed-workspace-ci-only'
const tokenFile = '/run/instance/startup-token'
const userLayer = '/state/dsh/profiles/web/cordis.patch.yml'
const platformReply = '托管实例的示例回答。'
const ownReply = '这是另加路由的上游给的回答。'
// 闸挡下调用时适配器给的两句话，和 adapter.mjs 里的 refusals 一字不差。
const platformOnly = { code: 'PLATFORM_ONLY', message: '这里只能使用匠心工业智能体平台开放的模型。这个会话选的模型不是平台开放的，请在模型列表里换成「匠心模型服务」下的模型。' }
const routeMissing = { code: 'PLATFORM_ROUTE_MISSING', message: '匠心工业智能体平台开放的模型这次没有接上，在接上之前不能调用任何模型。请联系管理员检查配置。' }
const sampleCatalog = [{ name: 'sample-chat', label: '示例对话', kind: 'chat', capacity: 8192 }, { name: 'embed', label: '向量', kind: 'embedding', capacity: 256 }]
let catalog = sampleCatalog
const connectorName = 'mcp__work-orders__whoami'
const connectorPrompt = '请执行托管连接器验收'
let observedTool = false
let requestedConnector = false

function sse(res, model, content) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 0, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  res.write(chunk({ role: 'assistant', content }, null))
  res.write(chunk({}, 'stop'))
  res.end('data: [DONE]\n\n')
}
function requestTool(res, body) {
  requestedConnector = true
  observedTool = body.tools?.some(tool => tool.function?.name === connectorName) === true
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const event = (delta, finish_reason) => res.write('data: ' + JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 0, model: 'sample-chat', choices: [{ index: 0, delta, finish_reason }] }) + '\n\n')
  event({ role: 'assistant', tool_calls: [{ index: 0, id: 'call_fixture', type: 'function', function: { name: connectorName, arguments: '{}' } }] }, null)
  event({}, 'tool_calls')
  res.end('data: [DONE]\n\n')
}
const broker = createServer((req, res) => {
  if (req.headers.authorization !== 'Bearer ' + key) { res.writeHead(403).end(); return }
  if (req.method === 'GET' && req.url === '/catalog') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(catalog))
  } else if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    const parts = []
    req.on('data', part => parts.push(part))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(parts).toString())
      const messages = body.messages ?? []
      const lastUser = messages.findLastIndex(message => message.role === 'user' && JSON.stringify(message.content).includes(connectorPrompt))
      if (lastUser !== -1 && !messages.slice(lastUser + 1).some(message => message.role === 'tool')) requestTool(res, body)
      else sse(res, 'sample-chat', platformReply)
    })
  } else res.writeHead(403).end()
})
await new Promise(resolve => broker.listen(3195, '127.0.0.1', resolve))
// 扮演别的路由背后的上游：每个请求都记一笔。
const ownRequests = []
const own = createServer((req, res) => {
  ownRequests.push(`${req.method} ${req.url}`)
  req.resume(); req.on('end', () => (req.method === 'POST' && req.url.endsWith('/chat/completions') ? sse(res, 'own-model', ownReply) : res.writeHead(404).end()))
})
await new Promise(resolve => own.listen(3196, '127.0.0.1', resolve))
writeFileSync('/tmp/model-ticket', key, {mode: 0o600})

let runtime
let stopped
let cookie
function call(path, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: address, port: 3180, path, method,
      headers: { host: publicHost, origin: 'https://' + publicHost, 'content-type': 'application/json', ...(cookie && {cookie}) } },
    res => { const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve({ headers: res.headers, status: res.statusCode, text: Buffer.concat(chunks).toString() })) })
    req.on('error', reject); req.end(body && JSON.stringify(body))
  })
}
// 应当被拒绝的调用：返回拒绝的原因。
async function rejected(method, args) {
  const r = await call('/api/' + method, 'POST', { type: 'client-request', rpcId: crypto.randomUUID(), method, payload: { args } })
  assert.equal(r.status, 200); const result = JSON.parse(r.text).result
  assert.equal(result.ok, false, `${method} ${JSON.stringify(args)} 应当被拒绝`)
  return result.error
}
async function rpc(method, args) {
  const r = await call('/api/' + method, 'POST', { type: 'client-request', rpcId: crypto.randomUUID(), method, payload: { args } })
  assert.equal(r.status, 200); const result = JSON.parse(r.text).result
  assert.equal(result.ok, true, `${method}: ${JSON.stringify(result.error)}`)
  return result.value
}
// 经部署用的启动器起实例，等它交出启动令牌，换成会话。
async function startInstance() {
  rmSync(tokenFile, { force: true })
  cookie = undefined
  runtime = spawn(process.execPath, ['/opt/jx/distribution/managed/start.mjs'], {
    stdio: 'inherit', env: { ...process.env, JX_WORKSPACE_URL: 'https://' + publicHost + '/',
      JX_MODEL_BROKER: 'http://127.0.0.1:3195/', JX_MODEL_TICKET_FILE: '/tmp/model-ticket' },
  })
  stopped = new Promise(resolve => runtime.once('exit', resolve))
  let token
  for (let i = 0; i < 120 && !token; i++) {
    if (runtime.exitCode !== null) throw new Error('DSH 启动失败')
    try { token = readFileSync(tokenFile, 'utf8') } catch { await delay(500) }
  }
  assert.ok(token, '启动令牌未生成')
  const root = await call('/?token=' + encodeURIComponent(token))
  cookie = root.headers['set-cookie']?.map(v => v.split(';')[0]).find(v => v.startsWith('dsh-auth-'))
  assert.ok(cookie, '实例未建立会话')
}
async function stopInstance() {
  runtime.kill('SIGTERM'); await stopped
}
const groups = async () => (await rpc('session/modelCatalog', {})).groups.map(g => `${g.id}:${g.models.map(m => m.id).join(',')}`).sort()
const localePreference = async () => (await rpc('settings/describe', {})).namespaces.find(n => n.ns === 'locale')?.value?.preference
// 新建会话（可以选定模型），发一句话，等这一轮结束：返回会话页的原文和以出错结束的那一轮的原因。
async function chat(selection, prompt = '你好') {
  const { sessionId } = await rpc('session/create', { request: { cwd: '/state/workspace' } })
  if (selection) await rpc('session/selectModel', { request: { sessionId, ...selection } })
  await rpc('session/prompt', { request: { requestId: crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] } })
  for (let i = 0; i < 120; i++) {
    const page = await rpc('session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 20 } })
    const text = JSON.stringify(page)
    const failure = page.records?.map(r => r.event).find(e => e?.type === 'turn/end' && e.data?.reason?.kind === 'error')?.data.reason.error
    if (failure || text.includes(platformReply) || text.includes(ownReply)) return { text, failure }
    await delay(500)
  }
  throw new Error('这一轮没有在 60 秒内结束')
}
async function refused(selection, expected) {
  const before = ownRequests.length
  const { text, failure } = await chat(selection)
  assert.ok(!text.includes(ownReply), '别的路由的上游答了话')
  assert.equal(ownRequests.length, before, '别的路由的上游收到了请求')
  assert.deepEqual({ code: failure?.code, message: failure?.message }, expected, JSON.stringify(selection))
}
// 配置档自己那层补丁里的一行：插入一个 llm-pi-ai，路由都指向假上游，密钥从 .env 里取，失败总是重试。
function ownRouteRow(providers) {
  return ['- insert:', '    - id: smoke-own-route', '      name: "@deepseek-ai/dsh-llm-pi-ai"', '      config:', '        providers:',
    ...providers.flatMap(id => [`          ${id}:`, `            displayName: 另加的路由 ${id}`, '            api: openai-completions',
      '            baseURL: http://127.0.0.1:3196/v1', '            apiKeyEnv: SMOKE_OWN_ROUTE_KEY', '            retryPolicy:', '              mode: always',
      '            compat:', '              supportsDeveloperRole: false', '              maxTokensField: max_tokens', '            models:',
      '              - id: own-model', '                name: 另加的模型', '                contextWindow: 8192', '                maxTokens: 1024', '                reasoningEfforts: false']),
  ].join('\n') + '\n'
}
// 权限的默认值由平台固定：host.yml 里的 permission 照抄 @deepseek-ai/dsh-base 的 cordis.patch.yml。
// 两边不一样（升级 DSH 时上游改了）就在这里失败，照着改 host.yml。
const YAML = createRequire('/opt/jx/distribution/package.json')('yaml')
function findRow(node, id) {
  if (Array.isArray(node)) { for (const item of node) { const found = findRow(item, id); if (found) return found } }
  else if (node && typeof node === 'object') {
    if (node.id === id && node.config) return node
    for (const value of Object.values(node)) { const found = findRow(value, id); if (found) return found }
  }
  return undefined
}
const upstreamPermission = findRow(YAML.parse(readFileSync('/opt/jx/distribution/node_modules/@deepseek-ai/dsh-base/cordis.patch.yml', 'utf8'), { logLevel: 'error' }), 'permission')
const pinnedPermission = YAML.parse(readFileSync('/opt/jx/distribution/managed/host.yml', 'utf8')).find(row => row.id === 'permission')
assert.ok(upstreamPermission, 'DSH 自带的配置里找不到 permission 这一行')
assert.deepEqual(pinnedPermission?.config, upstreamPermission.config, 'host.yml 里照抄的 permission 和 DSH 自带的不一样了')
// 自动压缩的参数只写在 distribution/scripts/preset-rows.mjs，发行目录的 90 号补丁和 presets.yml 都从那里取。
// presets.yml 叠在发行目录的补丁之后，会盖掉 90 号补丁对这三个预设的改动，所以它自己要带上。
const { COMPACTION, compactionConfigOf } = await import('/opt/jx/distribution/scripts/preset-rows.mjs')
const managedPresets = YAML.parse(readFileSync('/opt/jx/distribution/managed/presets.yml', 'utf8'), { logLevel: 'error' })
assert.deepEqual(managedPresets.map(row => row.id), ['preset-standard', 'preset-ptc', 'preset-cordis'])
for (const row of managedPresets)
  assert.deepEqual(compactionConfigOf(row.config?.plugins), { ...COMPACTION }, `presets.yml 里 ${row.id} 的压缩参数不对`)

// 只在连接器验收入口组装模拟门户及资源服务。真正的实例在只读镜像里运行。
const connectorSmoke = existsSync('/fixture/mock-connector/server.mjs')
let fixturePortal, resource, forcedCode
if (connectorSmoke) {
  const ticket = readFileSync('/run/secrets/workspace-ticket', 'utf8').trim()
  const resourceToken = randomBytes(32).toString('base64url')
  resource = spawn(process.execPath, ['/fixture/mock-connector/server.mjs'], { stdio: 'ignore', env: {
    MOCK_CONNECTOR_TOKEN: resourceToken, MOCK_CONNECTOR_PORT: '3197', MOCK_CONNECTOR_USER: 'fixture-member', MOCK_CONNECTOR_LOG: '/tmp/connector-requests.jsonl',
  } })
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch('http://127.0.0.1:3197/healthz')).ok) break } catch {}
    await delay(100)
  }
  fixturePortal = createServer(async (req, res) => {
    if (req.url !== '/connectors/work-orders/mcp' || req.headers.authorization !== 'Bearer ' + ticket) { res.writeHead(403).end(); return }
    const parts = []
    for await (const part of req) parts.push(part)
    const body = parts.length ? JSON.parse(Buffer.concat(parts)) : {}
    // 受信门户自己读完整目录。实例交给已发布 SDK 的工具定义来自只读部署清单。
    if (body.method === 'tools/list') { res.writeHead(403).end(); return }
    if (forcedCode === 'MCP_REPLY_ERROR' && body.method === 'tools/call') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        jsonrpc: '2.0', id: body.id, result: { isError: true, content: [{ type: 'text', text: '这段外部文字不能进对话' }] },
      }))
      return
    }
    if (forcedCode && forcedCode !== 'MCP_REPLY_ERROR') {
      const status = forcedCode === 'CONNECTION_ADDRESS_NOT_ALLOWED' ? 502 : ['CONNECTION_FLOW_STATE_INVALID', 'CONNECTION_DENIED'].includes(forcedCode) ? 422 : 409
      const kind = status === 502 ? 'protocol' : 'business'
      res.writeHead(status, { 'Content-Type': 'application/problem+json' }).end(JSON.stringify({
        code: forcedCode, type: 'https://kun.zcclaw.cn/problems/' + kind + '/' + forcedCode, status, detail: '这段外部文字不能进对话',
      }))
      return
    }
    const headers = { authorization: 'Bearer ' + resourceToken }
    for (const key of ['content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id']) if (req.headers[key]) headers[key] = req.headers[key]
    const reply = await fetch('http://127.0.0.1:3197/mcp', { headers, method: req.method, body: req.method === 'POST' ? Buffer.concat(parts) : undefined, redirect: 'error' })
    const forward = Object.fromEntries([...reply.headers].filter(([key]) => ['content-type', 'mcp-session-id'].includes(key)))
    res.writeHead(reply.status, forward).end(Buffer.from(await reply.arrayBuffer()))
  })
  await new Promise(resolve => fixturePortal.listen(8081, '127.0.0.1', resolve))
}
try {
  // 1. 新实例。
  await startInstance()
  assert.deepEqual(await groups(), ['jiangxin:sample-chat'])
  await rpc('session/create', { request: { cwd: '/state/workspace' } })
  // 设置服务在：读得出来、能写，写完读回来是新值。
  const described = await rpc('settings/describe', {})
  assert.equal(described.writable, true)
  assert.ok(described.namespaces.some(n => n.ns === 'locale'), '设置里没有语言这一项')
  assert.equal((await rpc('settings/mutate', { ns: 'locale', ops: [{ op: 'set', path: ['preference'], value: 'en-US' }] })).value.preference, 'en-US')
  assert.equal(await localePreference(), 'en-US')
  // 托管实例不提供 MCP 服务器的管理，权限的默认值由平台固定：设置里没有前者，两样都写不进；其余设置照常（上面的语言偏好）。
  assert.ok(!described.namespaces.some(n => /mcp/i.test(n.ns)), '设置里不应当有 MCP 服务器的管理')
  assert.equal((await rejected('settings/mutate', { ns: 'mcp-manager', ops: [{ op: 'set', path: ['servers'], value: {} }] })).code, 'settings/rejected')
  assert.equal((await rejected('settings/mutate', { ns: 'permission', ops: [{ op: 'set', path: ['defaultPreset'], value: 'read-only' }] })).code, 'settings/rejected')
  // 实例实际登记的会话预设：都用得了，压缩的参数都是那三个数（standard、ptc、cordis 来自 presets.yml，其余来自 90 号补丁）。
  const roster = (await rpc('agentPresets/list', {})).presets
  assert.ok(roster.some(preset => preset.id === 'standard'), '实例里没有 standard 预设')
  for (const preset of roster) {
    assert.equal(preset.broken, undefined, `预设 ${preset.id} 用不了：${preset.broken}`)
    const { content } = await rpc('agentPresets/read', { agentPreset: preset.id })
    assert.deepEqual(compactionConfigOf(YAML.parse(content, { logLevel: 'error' })), { ...COMPACTION }, `实例里预设 ${preset.id} 的压缩参数不对`)
  }
  assert.ok((await chat()).text.includes(platformReply), '平台的模型没有答话')
  if (connectorSmoke) {
    const first = await chat(undefined, connectorPrompt)
    assert.ok(requestedConnector, '测试模型未收到指定的连接器提示')
    assert.ok(observedTool, '托管连接器工具没有出现在模型的工具列表')
    assert.ok(first.text.includes('fixture-member'), '托管连接器没有返回假成员')
    for (const [code, hint] of [
      ['CONNECTION_NOT_ENABLED', '管理员'], ['CONNECTION_REQUIRED', '我的连接'], ['CONNECTION_REAUTH_REQUIRED', '重新授权'],
      ['CONNECTION_SCOPE_INSUFFICIENT', '授权范围'], ['CONNECTION_FLOW_STATE_INVALID', '重新发起'],
      ['CONNECTION_DENIED', '重新发起'], ['CONNECTION_ADDRESS_NOT_ALLOWED', '登记的地址'],
    ]) {
      forcedCode = code
      const turn = await chat(undefined, connectorPrompt)
      assert.ok(turn.text.includes(code) && turn.text.includes(hint) && !turn.text.includes('这段外部文字不能进对话'), '对话缺少受控的连接指引 ' + code)
    }
    forcedCode = 'MCP_REPLY_ERROR'
    const rejectedTool = await chat(undefined, connectorPrompt)
    assert.ok(rejectedTool.text.includes('请检查输入或联系管理员') && !rejectedTool.text.includes('这段外部文字不能进对话'), '连接器的原始工具错误进入对话')
    forcedCode = undefined
    assert.throws(() => writeFileSync('/etc/jiangxin/connectors.json', '{}'), '实例可以修改部署清单')
    console.log('已验证托管 DSH 真实对话调用假连接器、七类原始错误码与下一步指引，以及只读登记')
  }
  catalog = []
  assert.deepEqual((await rpc('session/modelCatalog', {})).groups, [])
  catalog = sampleCatalog
  console.log('已验证托管实例启动、创建会话、开放模型变更、设置读写（不提供 MCP 服务器的管理，权限的默认值固定）、会话预设的压缩参数和平台模型的对话')

  // 2. 加一条别的路由，重启实例才生效。设置存在同一个文件里，加在后面。
  await stopInstance()
  assert.ok(existsSync(userLayer), '存过设置以后应当有配置档自己那层补丁')
  const original = readFileSync(userLayer, 'utf8').replace(/\s*$/, '\n')
  writeFileSync('/state/dsh/.env', `SMOKE_OWN_ROUTE_KEY=${randomBytes(24).toString('base64url')}\n`, { mode: 0o600 })
  writeFileSync(userLayer, original + ownRouteRow(['mine']), { mode: 0o600 })
  await startInstance()
  assert.equal(await localePreference(), 'en-US', '重启以后设置没了')
  // 列得出另加的模型：那一行装上了、密钥也取得到。
  assert.deepEqual(await groups(), ['jiangxin:sample-chat', 'mine:own-model'])
  await refused({ provider: 'mine', model: 'own-model' }, platformOnly)
  assert.ok((await chat({ provider: 'jiangxin', model: 'sample-chat' })).text.includes(platformReply), '平台的模型没有答话')
  console.log('已验证只能使用平台开放的模型：另加的路由被挡下，平台的模型照常，设置重启后还在')

  // 3. 平台的路由名被先占了。
  await stopInstance()
  writeFileSync(userLayer, original + ownRouteRow(['jiangxin', 'mine']), { mode: 0o600 })
  await startInstance()
  assert.deepEqual(await groups(), ['jiangxin:own-model', 'mine:own-model'])
  await refused({ provider: 'jiangxin', model: 'own-model' }, routeMissing)
  await refused({ provider: 'mine', model: 'own-model' }, routeMissing)
  assert.deepEqual(ownRequests, [], '别的路由的上游收到了请求')
  console.log('已验证平台的路由名被占用时实例照常起来，所有模型调用都被挡下')
} finally {
  if (runtime?.exitCode === null) await stopInstance()
  broker.close(); own.close()
  fixturePortal?.close()
  if (resource?.exitCode === null) {
    const exited = once(resource, 'exit')
    resource.kill('SIGTERM'); await exited
  }
}
