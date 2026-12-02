// 为两页浏览器验收建立一次性的真实平台、网关及独立密钥库。账号、密码、密钥只用于这个本机实例。
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const managementOnly = process.argv.slice(2).includes('--management-only')
if (process.argv.slice(2).some(value => value !== '--management-only')) throw new Error('验收参数只接受 --management-only。')
const root = fileURLToPath(new URL('../..', import.meta.url))
if (!process.env.JX_DEVENV_KUN_ROOT) throw new Error('请把 JX_DEVENV_KUN_ROOT 指向包含连接器账号、网关和代发接口的本机 Kun 检出。')
const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:QIAN_|DEBUG$|NODE_DEBUG$|PWDEBUG$|NODE_OPTIONS$)/i.test(name)))
const instance = 'connections-' + randomBytes(8).toString('hex')
const state = await mkdtemp(join(tmpdir(), 'jx-' + instance + '-'))
const vault = 'jx-' + instance + '-vault'
const secretDir = join(state, 'secrets')
const mockClientSecret = randomBytes(32).toString('base64url')
const resourceSecret = randomBytes(32).toString('base64url')
const dev = join(root, 'tools/dev-env/dev-env.sh')
const children = new Set()
const controller = new AbortController()
const mocks = []
let vaultCreated = false, upStarted = false, env
let step = '准备本机环境'
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { controller.abort(); for (const child of children) child.kill('SIGTERM') })

async function run(command, args, { input, environment = baseEnv, capture = false, report = false, diagnose = false, cleanup = false } = {}) {
  if (!cleanup) controller.signal.throwIfAborted()
  const child = spawn(command, args, { cwd: root, env: environment, stdio: ['pipe', 'pipe', report || diagnose ? 'pipe' : 'ignore'] })
  if (!cleanup) children.add(child)
  child.stdin.on('error', () => {})
  child.stdin.end(input)
  const output = []
  child.stdout.on('data', part => { if (capture || report || diagnose) output.push(part) })
  if (report || diagnose) child.stderr.on('data', part => output.push(part))
  try {
    const [code] = await once(child, 'close')
    const result = Buffer.concat(output).toString().trim()
    if (report) for (const line of result.split('\n')) {
      if (/^(通过：两个真实 Kun 浏览器会话|真实 Kun 页面验收失败：)/.test(line)) console.log(line)
    }
    if (code !== 0) {
      if (diagnose) {
        const files = ['platform.log', 'gateway.log', 'jobs/migrate.log']
        const diag = [result, ...await Promise.all(files.map(name => readFile(join(state, 'logs', name), 'utf8').catch(() => '')))].join('\n')
        const phases = ['构建 Kun', '起数据库与缓存', '迁移数据库', '安装并激活系统组件修订', '引导首个平台运营账号', '起假模型上游', '起平台宿主', '起网关', '种子数据']
        const latest = phases.filter(name => result.includes(name)).at(-1)
        const known = ['身份专用连接器凭据库未配置', '取防伪令牌', '平台运营首登', '平台运营登录', '读确认页的请求', '授权请求没有到确认页', '开通工作空间', '演示管理员首登', '认证服务未启动', 'load failed', 'qian.identity.server', '挂载失败', '主密钥', '配置无效', 'Connection refused', 'PostgresException', 'UnauthorizedAccessException', 'InvalidOperationException', 'TimeoutException', 'Permission denied']
        const codes = [...new Set(diag.match(/\b(?:CS|NU|MSB)\d{4}\b|\bHTTP \d{3}\b|平台答了 \d{3}|\b(?:SQLSTATE|SqlState)[: ]+[0-9A-Z]{5}\b/g) ?? [])]
        const signals = known.filter(name => diag.includes(name)).concat(codes)
        if (latest || signals.length) console.error('Kun 联调环境' + (latest ? '阶段「' + latest + '」' : '') + (signals.length ? '，诊断 ' + signals.join('、') : ''))
      }
      throw new Error(command + ' 退出码 ' + code)
    }
    return result
  } finally { children.delete(child) }
}
async function ports(count) {
  const reservations = []
  try {
    for (let index = 0; index < count; index++) {
      const server = createServer()
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      reservations.push(server)
    }
    return reservations.map(server => server.address().port)
  } finally {
    await Promise.all(reservations.map(server => new Promise(resolve => server.close(resolve))))
  }
}
function startMock(path, env) {
  const child = spawn(process.execPath, [join(root, path)], { cwd: root, stdio: 'ignore', env })
  mocks.push(child)
}
async function healthy(url, name) {
  const response = await fetch(new URL('/healthz', url), { redirect: 'error' })
  return response.ok && (await response.json()).service === name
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
async function verifyLogs(directory) {
  const privateValue = /(?:[?&](?:code|state|code_verifier)=|Bearer\s+|"(?:access_token|refresh_token|id_token|client_secret)"\s*:\s*")[A-Za-z0-9._~-]{12,}|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+/i
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, item.name)
    if (item.isDirectory() && (item.name === 'logs' || item.name === 'jobs')) await verifyLogs(path)
    if (!item.isFile() || !/\.(?:log|jsonl)$/.test(item.name)) continue
    const data = await readFile(path, 'utf8')
    if (data.includes(mockClientSecret) || data.includes(resourceSecret) || privateValue.test(data)) throw new Error('日志含凭据')
  }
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
  await writeFile(join(state, 'instance'), instance + '\n', { mode: 0o600, flag: 'wx' })
  await mkdir(secretDir, { mode: 0o700 })
  step = '启动仓库的两个本机假服务'
  const [identityPort, resourcePort, oauthPort] = await ports(3)
  const issuer = 'http://127.0.0.1:' + oauthPort
  const resourceUrl = 'http://127.0.0.1:' + resourcePort + '/mcp'
  startMock('tools/mock-oauth/server.mjs', { MOCK_OAUTH_PORT: String(oauthPort), MOCK_OAUTH_LOG: join(state, 'mock-oauth.jsonl'), MOCK_OAUTH_CLIENT_ID: 'jx-pages', MOCK_OAUTH_CLIENT_SECRET: mockClientSecret,
    MOCK_OAUTH_REDIRECT_URIS: 'http://127.0.0.1:' + identityPort + '/connect/grant/callback/work-orders', MOCK_OAUTH_RS_ID: 'mock-resource',
    MOCK_OAUTH_RS_SECRET: resourceSecret, MOCK_OAUTH_RS_RESOURCE: resourceUrl, MOCK_OAUTH_RESOURCES: resourceUrl, MOCK_OAUTH_SCOPES: 'read' })
  startMock('tools/mock-connector/server.mjs', { MOCK_CONNECTOR_PORT: String(resourcePort), MOCK_CONNECTOR_AUTH: 'oauth', MOCK_CONNECTOR_OAUTH_ISSUER: issuer,
      MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'mock-resource', MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: resourceSecret, MOCK_CONNECTOR_RESOURCE: resourceUrl, MOCK_CONNECTOR_LOG: join(state, 'mock-requests.jsonl') })
  await Promise.all([waitUntil(() => healthy(issuer, 'jiangxin-mock-oauth'), 10000), waitUntil(() => healthy(resourceUrl, 'jiangxin-mock-connector'), 10000)])
  step = '建立临时 PostgreSQL 凭据专库'
  const settings = await makeVault()
  const registration = { Id: 'work-orders', DisplayName: '工单服务', Resource: resourceUrl, Issuer: issuer, ClientId: 'jx-pages', ClientSecretRef: 'secretRef://platform/connections/work-orders/client', TokenEndpointAuthMethod: 'client_secret_basic', Scopes__0: 'read', AllowedInternalAddresses__0: '127.0.0.1' }
  env = { ...baseEnv, JX_DEVENV_STATE: state, JX_DEVENV_INSTANCE: instance, JX_DEVENV_IDENTITY_PORT: String(identityPort),
    QIAN_Identity__Connections__LandingPath: '/login/account/connections', QIAN_Logging__LogLevel__Default: 'Warning', 'QIAN_Logging__LogLevel__Microsoft.AspNetCore': 'Warning', QIAN_Logging__LogLevel__OpenIddict: 'Warning' }
  for (const [name, value] of Object.entries(settings)) env['QIAN_Identity__Connections__Vault__' + name] = value
  for (const [name, value] of Object.entries(registration)) env['QIAN_Identity__Connections__Connectors__0__' + name] = value
  step = '构建并启动专用 Kun 平台和网关'
  console.log(step)
  upStarted = true
  await run(dev, ['up'], { environment: env, diagnose: true })
  step = '核对专库表、引导密钥证明和迁移登录卸载'
  const check = "SELECT EXISTS (SELECT 1 FROM plugin_qian_config_secrets.master_key_checks WHERE key_id='pages') AND to_regclass('plugin_qian_config_secrets.secret_versions') IS NOT NULL;"
  const proven = await run('docker', ['exec', '-i', vault, 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-U', 'jx_vault_platform', '-d', 'connection_vault'], { input: check, capture: true })
  if (proven !== 't') throw new Error('专库证明缺失')
  try { await access(join(secretDir, 'connections-vault-migration')); throw new Error('运行时仍挂迁移登录') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  console.log('真实 Kun 凭据专库、密钥证明、平台、网关和工作空间种子已就绪。')
  step = '运行两个浏览器会话'
  await run(process.execPath, [join(root, 'apps/console/tests/kun-connections.mjs'), ...(managementOnly ? ['--management-only'] : [])], { environment: { ...baseEnv, JX_CONNECTIONS_E2E_STATE: state, JX_CONNECTIONS_E2E_OAUTH: issuer }, report: true })
} catch (error) {
  // 子进程可能处理浏览器凭据及回调，只对外输出受控的阶段和退出码。
  const code = /退出码 (\d+)$/.exec(error?.message ?? '')?.[1]
  console.error('连接器页面验收未完成：' + step + (code ? '，退出码 ' + code : ''))
  process.exitCode = 1
} finally {
  try { await verifyLogs(state) } catch { console.error('本轮日志隐私检查失败，临时日志将清理。'); process.exitCode = 1 }
  const clean = []
  let hostsStopped = true
  if (upStarted) {
    try { await run(dev, ['down', '--purge'], { environment: env, cleanup: true }) }
    catch { hostsStopped = false }
  }
  if (vaultCreated) clean.push(run('docker', ['rm', '-f', vault], { cleanup: true }))
  for (const mock of mocks) {
    if (mock.exitCode === null && !mock.signalCode) {
      const closed = once(mock, 'exit')
      mock.kill('SIGTERM')
      clean.push(closed)
    }
  }
  const result = await Promise.allSettled(clean)
  if (hostsStopped && result.every(entry => entry.status === 'fulfilled')) await rm(state, { recursive: true, force: true })
  else { console.error('临时验收环境还需清理，状态目录 ' + state); process.exitCode = 1 }
}
