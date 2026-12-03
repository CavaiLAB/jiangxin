// 同一状态目录的 AppHost 持有 .apphost.lock，发布端口后再原子替换 endpoints.json。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const state = process.argv[2]
const lock = join(state, '.apphost.lock')
const manifest = join(state, 'endpoints.json')

function currentHost() {
  try {
    return execFileSync('lsof', ['-nP', '-t', '--', lock], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\s+/).filter(Boolean)
  } catch (error) {
    if (error.status === 1) return []
    throw error
  }
}

// 升级前已在运行的 AppHost 没有发布进程号。从 Aspire 的实时资源查询其 HTTP 端点。
function describeEndpoints() {
  const cli = fileURLToPath(new URL('./cli.sh', import.meta.url))
  const json = execFileSync('bash', [cli, 'describe', '--format', 'Json'], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'],
  })
  const resources = JSON.parse(json).resources
  const directory = realpathSync(state)
  function httpEndpoint(name) {
    const resource = resources.find(item => {
      const source = item.environment?.JX_DEVENV_STATE
      return item.displayName === name && source && existsSync(source) && realpathSync(source) === directory
    })
    const endpoint = resource?.urls?.find(item => item.name === 'http')
    if (!endpoint) throw new Error('资源尚未发布 HTTP 端点')
    const url = new URL(endpoint.url)
    // Dashboard 用 localhost 展示回环地址；本机身份服务登记的 OIDC issuer 使用 IPv4。
    if (url.hostname === 'localhost') url.hostname = '127.0.0.1'
    return url.href
  }
  return { issuer: httpEndpoint('platform'), gateway: httpEndpoint('gateway') }
}

async function endpoints() {
  if (!existsSync(lock)) return null
  const deadline = Date.now() + 30000
  let nextDescribe = 0
  do {
    const owners = currentHost()
    if (!owners.length) return null
    if (existsSync(manifest)) {
      const snapshot = JSON.parse(readFileSync(manifest, 'utf8'))
      if (owners.includes(String(snapshot.appHostPid))) return snapshot
      if (snapshot.appHostPid === undefined && Date.now() >= nextDescribe) {
        try { return describeEndpoints() } catch { /* 新实例可能还在准备资源。 */ }
        nextDescribe = Date.now() + 3000
      }
    }
    await delay(500)
  } while (Date.now() < deadline)
  throw new Error('当前 Aspire 尚未发布 platform 和 gateway 地址，请查看 pnpm dev 的启动输出。')
}

try {
  const pair = await endpoints()
  if (pair) {
    const issuer = new URL(pair.issuer).href
    const port = readFileSync(new URL('./login-port', import.meta.url), 'utf8').trim()
    const expected = `http://127.0.0.1:${port}/`
    if (issuer !== expected) {
      throw new Error(`当前 Aspire 发布的登录地址是 ${issuer}。请先运行 pnpm dev:stop，再运行 pnpm dev，以启用本机登录地址 ${expected}`)
    }
    console.log(issuer, new URL(pair.gateway).href)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
