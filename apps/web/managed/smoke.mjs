// 在构建好的托管镜像里运行，只使用测试目录服务。入口和会话预设与部署相同。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer, request } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

const publicHost = 'workspace.example.test'
const address = Object.values(networkInterfaces()).flat().find(a => a?.family === 'IPv4' && !a.internal).address
const key = 'managed-workspace-ci-only'
let catalog = [{ name: 'sample-chat', label: '示例对话', kind: 'chat', capacity: 8192 }, { name: 'embed', label: '向量', kind: 'embedding', capacity: 256 }]
const broker = createServer((req, res) => {
  if (req.url !== '/catalog' || req.headers.authorization !== 'Bearer ' + key) { res.writeHead(403).end(); return }
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(catalog))
})
await new Promise(resolve => broker.listen(3195, '127.0.0.1', resolve))
writeFileSync('/tmp/model-ticket', key, {mode: 0o600})
const runtime = spawn(process.execPath, ['/opt/jx/distribution/managed/start.mjs'], {
  stdio: 'inherit', env: { ...process.env, JX_WORKSPACE_URL: 'https://' + publicHost + '/',
    JX_MODEL_BROKER: 'http://127.0.0.1:3195/', JX_MODEL_TICKET_FILE: '/tmp/model-ticket' },
})
const stopped = new Promise(resolve => runtime.once('exit', resolve))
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
  assert.equal(result.ok, true, JSON.stringify(result.error))
  return result.value
}
try {
  let token
  for (let i = 0; i < 120 && !token; i++) {
    if (runtime.exitCode !== null) throw new Error('DSH 启动失败')
    try { token = readFileSync('/run/instance/startup-token', 'utf8') } catch { await delay(500) }
  }
  assert.ok(token, '启动令牌未生成')
  const root = await call('/?token=' + encodeURIComponent(token))
  cookie = root.headers['set-cookie']?.map(v => v.split(';')[0]).find(v => v.startsWith('dsh-auth-'))
  assert.ok(cookie, '实例未建立会话')
  const current = await rpc('session/modelCatalog', {})
  assert.deepEqual(current.groups.map(g => g.models.map(m => m.id)), [['sample-chat']])
  await rpc('session/create', { request: { cwd: '/state/workspace' } })
  catalog = []
  assert.deepEqual((await rpc('session/modelCatalog', {})).groups, [])
  console.log('已验证托管实例启动、创建会话和开放模型变更')
} finally {
  runtime.kill('SIGTERM'); await stopped; broker.close()
}
