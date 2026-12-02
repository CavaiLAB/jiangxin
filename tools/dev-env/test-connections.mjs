// 为两页浏览器验收建立一次性的真实平台、网关及独立密钥库。账号、密码、密钥只用于这个本机实例。
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { startAuthorizationServer } from '../mock-oauth/authorization-server.mjs'
import { loadConfig } from '../mock-oauth/config.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
if (!process.env.JX_DEVENV_KUN_ROOT) throw new Error('请把 JX_DEVENV_KUN_ROOT 指向包含连接器账号、网关和代发接口的本机 Kun 检出。')
const instance = 'connections-' + randomBytes(8).toString('hex')
const state = await mkdtemp(join(tmpdir(), 'jx-' + instance + '-'))
const vault = 'jx-' + instance + '-vault'
const secretDir = join(state, 'secrets')
const mockClientSecret = randomBytes(32).toString('base64url')
const resourceSecret = randomBytes(32).toString('base64url')
const dev = join(root, 'tools/dev-env/dev-env.sh')
const children = new Set()
const controller = new AbortController()
let oauth, resource, vaultCreated = false, upStarted = false, env
let step = '准备本机环境'
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { controller.abort(); for (const child of children) child.kill('SIGTERM') })

async function run(command, args, { input, environment = process.env, capture = false, report = false, cleanup = false } = {}) {
  if (!cleanup) controller.signal.throwIfAborted()
  const child = spawn(command, args, { cwd: root, env: environment, stdio: ['pipe', 'pipe', 'ignore'] })
  if (!cleanup) children.add(child)
  child.stdin.on('error', () => {})
  child.stdin.end(input)
  const output = []
  child.stdout.on('data', part => { if (capture || report) output.push(part) })
  try {
    const [code] = await once(child, 'close')
    const result = Buffer.concat(output).toString().trim()
    if (report) for (const line of result.split('\n')) {
      if (/^(通过：两个真实 Kun 浏览器会话|真实 Kun 页面验收失败：)/.test(line)) console.log(line)
    }
    if (code !== 0) throw new Error(command + ' 退出码 ' + code)
    return result
  } finally { children.delete(child) }
}
async function port() {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const value = server.address().port
  await new Promise(resolve => server.close(resolve)); return value
}
const secret = (file, content) => writeFile(file, content, { mode: 0o600 })
async function waitUntil(check, timeout) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    controller.signal.throwIfAborted()
    try { if (await check()) return } catch {}
    await delay(250)
  }
  throw new Error('服务未就绪')
}
async function makeVault() {
  const db = 'connection_vault', owner = 'jx_vault_migration', adminPwd = randomBytes(24).toString('hex')
  const tenantPwd = randomBytes(24).toString('hex'), platformPwd = randomBytes(24).toString('hex')
  const tenant = 'jx_vault_tenant', platform = 'jx_vault_platform'
  const init = join(secretDir, 'vault-postgres-env')
  await secret(init, 'POSTGRES_DB=' + db + '\nPOSTGRES_USER=' + owner + '\nPOSTGRES_PASSWORD=' + adminPwd + '\n')
  await run('docker', ['run', '--rm', '-d', '--name', vault, '--env-file', init, '-p', '127.0.0.1::5432', process.env.JX_DEVENV_PG_IMAGE || 'postgres:16-alpine',
    'postgres', '-c', 'log_statement=none', '-c', 'log_min_error_statement=panic'])
  vaultCreated = true
  await waitUntil(async () => { await run('docker', ['exec', vault, 'pg_isready', '-h', '127.0.0.1', '-U', owner, '-d', db]); return true }, 60000)
  const binding = await run('docker', ['port', vault, '5432/tcp'], { capture: true })
  const exposed = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1]
  if (!exposed) throw new Error('专库未绑定本机')
  const sql = `REVOKE ALL ON DATABASE ${db} FROM PUBLIC;\nCREATE ROLE ${tenant} LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT PASSWORD '${tenantPwd}';\nCREATE ROLE ${platform} LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT PASSWORD '${platformPwd}';\nGRANT CONNECT ON DATABASE ${db} TO ${tenant}, ${platform};\n`
  await run('docker', ['exec', '-i', vault, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-U', owner, '-d', db], { input: sql })
  const dsn = (user, pwd) => `Host=127.0.0.1;Port=${exposed};Database=${db};Username=${user};Password=${pwd}`
  const tenantFile = join(secretDir, 'connections-vault-tenant'), platformFile = join(secretDir, 'connections-vault-platform'), keyFile = join(secretDir, 'connections-master')
  await Promise.all([secret(tenantFile, dsn(tenant, tenantPwd)), secret(platformFile, dsn(platform, platformPwd)), secret(join(secretDir, 'connections-vault-migration'), dsn(owner, adminPwd)), secret(keyFile, randomBytes(32).toString('base64'))])
  await rm(init)
  const mount = join(secretDir, 'connector-projection')
  await mkdir(join(mount, 'dev', 'connector-oauth'), { recursive: true, mode: 0o700 })
  await secret(join(mount, 'dev', 'connector-oauth', 'client'), mockClientSecret)
  return { TenantConnectionFile: tenantFile, PlatformConnectionFile: platformFile, TenantRole: tenant, PlatformRole: platform,
    CurrentKeyId: 'pages', KeyFiles__pages: keyFile, MountRoot: mount, Bindings__0__Reference: 'secretRef://platform/connections/work-orders/client',
    Bindings__0__Locator: 'secretRef://k8s/dev/connector-oauth#client' }
}
try {
  await mkdir(secretDir, { mode: 0o700 })
  step = '启动仓库的两个本机假服务'
  const identityPort = await port(), resourcePort = await port()
  const resourceUrl = 'http://127.0.0.1:' + resourcePort + '/mcp'
  oauth = await startAuthorizationServer(loadConfig({ MOCK_OAUTH_PORT: '0', MOCK_OAUTH_CLIENT_ID: 'jx-pages', MOCK_OAUTH_CLIENT_SECRET: mockClientSecret,
    MOCK_OAUTH_REDIRECT_URIS: 'http://127.0.0.1:' + identityPort + '/connect/grant/callback/work-orders', MOCK_OAUTH_RS_ID: 'mock-resource',
    MOCK_OAUTH_RS_SECRET: resourceSecret, MOCK_OAUTH_RS_RESOURCE: resourceUrl, MOCK_OAUTH_RESOURCES: resourceUrl, MOCK_OAUTH_SCOPES: 'read' }))
  resource = spawn(process.execPath, [join(root, 'tools/mock-connector/server.mjs')], { cwd: root, stdio: 'ignore',
    env: { MOCK_CONNECTOR_PORT: String(resourcePort), MOCK_CONNECTOR_AUTH: 'oauth', MOCK_CONNECTOR_OAUTH_ISSUER: oauth.issuer,
      MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'mock-resource', MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: resourceSecret, MOCK_CONNECTOR_RESOURCE: resourceUrl, MOCK_CONNECTOR_LOG: join(state, 'mock-requests.jsonl') } })
  await waitUntil(async () => { const reply = await fetch(new URL('/healthz', resourceUrl)); await reply.body?.cancel(); return reply.ok }, 10000)
  step = '建立临时 PostgreSQL 凭据专库'
  const settings = await makeVault()
  const registration = { Id: 'work-orders', DisplayName: '工单服务', Resource: resourceUrl, Issuer: oauth.issuer, ClientId: 'jx-pages', ClientSecretRef: 'secretRef://platform/connections/work-orders/client', TokenEndpointAuthMethod: 'client_secret_basic', Scopes__0: 'read', AllowedInternalAddresses__0: '127.0.0.1' }
  env = { ...process.env, JX_DEVENV_STATE: state, JX_DEVENV_INSTANCE: instance, JX_DEVENV_IDENTITY_PORT: String(identityPort),
    Identity__Connections__LandingPath: '/login/account/connections', Logging__LogLevel__Default: 'Warning', 'Logging__LogLevel__Microsoft.AspNetCore': 'Warning', Logging__LogLevel__OpenIddict: 'Warning' }
  for (const [name, value] of Object.entries(settings)) env['Identity__Connections__Vault__' + name] = value
  for (const [name, value] of Object.entries(registration)) env['Identity__Connections__Connectors__0__' + name] = value
  step = '构建并启动专用 Kun 平台和网关'
  console.log(step)
  upStarted = true
  await run(dev, ['up'], { environment: env })
  step = '运行两个浏览器会话'
  await run(process.execPath, [join(root, 'apps/console/tests/kun-connections.mjs')], { environment: { ...process.env, JX_CONNECTIONS_E2E_STATE: state, JX_CONNECTIONS_E2E_OAUTH: oauth.issuer }, report: true })
} catch (error) {
  // 子进程可能处理浏览器凭据及回调，只对外输出受控的阶段和退出码。
  const code = /退出码 (\d+)$/.exec(error?.message ?? '')?.[1]
  console.error('连接器页面验收未完成：' + step + (code ? '，退出码 ' + code : ''))
  process.exitCode = 1
} finally {
  const clean = []
  let hostsStopped = true
  if (upStarted) {
    try { await run(dev, ['down', '--purge'], { environment: env, cleanup: true }) }
    catch { hostsStopped = false }
  }
  if (vaultCreated) clean.push(run('docker', ['rm', '-f', vault], { cleanup: true }))
  if (resource && resource.exitCode === null && !resource.signalCode) { const closed = once(resource, 'exit'); resource.kill('SIGTERM'); clean.push(closed) }
  if (oauth) clean.push(oauth.close())
  const result = await Promise.allSettled(clean)
  if (hostsStopped && result.every(entry => entry.status === 'fulfilled')) await rm(state, { recursive: true, force: true })
  else { console.error('临时验收环境还需清理，状态目录 ' + state); process.exitCode = 1 }
}
