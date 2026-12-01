// 在构建好的托管镜像里运行，只使用测试目录服务。入口和会话预设与部署相同。
// 实例前后起三次，状态目录（/state）一直留着，和实例以后被重新拉起时一样：
//   1. 新实例：开放的模型、开放模型的变更、设置服务（读、写、写完读回来）、平台模型的一轮对话；
//   2. 配置档自己那层补丁里加一条别的路由（背后是这里起的一个假上游）：选它的对话被挡下，
//      假上游一次请求都没收到；平台的模型照常；刚才存的设置还在；
//   3. 同一层里换成一条和平台同名的路由：实例照常起来，选哪条路由的对话都被挡下。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer, request } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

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

function sse(res, model, content) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 0, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  res.write(chunk({ role: 'assistant', content }, null))
  res.write(chunk({}, 'stop'))
  res.end('data: [DONE]\n\n')
}
const broker = createServer((req, res) => {
  if (req.headers.authorization !== 'Bearer ' + key) { res.writeHead(403).end(); return }
  if (req.method === 'GET' && req.url === '/catalog') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(catalog))
  } else if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    req.resume(); req.on('end', () => sse(res, 'sample-chat', platformReply))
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
async function chat(selection) {
  const { sessionId } = await rpc('session/create', { request: { cwd: '/state/workspace' } })
  if (selection) await rpc('session/selectModel', { request: { sessionId, ...selection } })
  await rpc('session/prompt', { request: { requestId: crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: '你好' }] } })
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
  assert.ok((await chat()).text.includes(platformReply), '平台的模型没有答话')
  catalog = []
  assert.deepEqual((await rpc('session/modelCatalog', {})).groups, [])
  catalog = sampleCatalog
  console.log('已验证托管实例启动、创建会话、开放模型变更、设置读写和平台模型的对话')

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
}
