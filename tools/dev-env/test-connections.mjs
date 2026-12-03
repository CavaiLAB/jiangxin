// 为两页浏览器验收建立一次性的真实平台、网关及独立密钥库。账号、密码、密钥只用于这个本机实例。
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const hosted = process.argv.includes('--hosted')
const runner = hosted ? process.env.JX_DEVENV_HOSTED_RUNNER : undefined
if (hosted && (!/^jx-hosted-[0-9a-f]{16}$/.test(runner ?? '') || hostname() !== runner)) throw new Error('整条链路应从 test-hosted-connectors.sh 启动。')
const managementOnly = process.argv.slice(2).includes('--management-only')
if (process.argv.slice(2).some(value => !['--management-only', '--hosted'].includes(value))) throw new Error('验收参数只接受 --management-only。')
const root = fileURLToPath(new URL('../..', import.meta.url))
if (!process.env.JX_DEVENV_KUN_ROOT) throw new Error('请把 JX_DEVENV_KUN_ROOT 指向包含连接器账号、网关和代发接口的本机 Kun 检出。')
const selectedEnv = (...names) => Object.fromEntries(names.filter(name => process.env[name] !== undefined).map(name => [name, process.env[name]]))
const baseEnv = selectedEnv('PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'LC_CTYPE')
const dockerEnv = { ...baseEnv, ...selectedEnv('DOCKER_CONFIG', 'DOCKER_CONTEXT', 'DOCKER_HOST') }
let dockerEndpoint
const instance = 'connections-' + (hosted ? runner.slice('jx-hosted-'.length) : randomBytes(8).toString('hex'))
const state = await mkdtemp(join(tmpdir(), 'jx-' + instance + '-'))
const vault = 'jx-' + instance + '-vault'
const secretDir = join(state, 'secrets')
const mockClientSecret = randomBytes(32).toString('base64url')
const resourceSecret = randomBytes(32).toString('base64url')
const dev = join(root, 'tools/dev-env/dev-env.sh')
const children = new Set()
const controller = new AbortController()
const mocks = []
let hostedOauth
let hostedFixture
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
      if (/^(通过：两个真实 Kun (?:浏览器会话|工作空间)|真实 Kun 页面验收失败：)/.test(line)) console.log(line)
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
function docker(args, options) {
  return run('docker', ['--host', dockerEndpoint, ...args], { ...options, environment: { ...baseEnv, ...selectedEnv('DOCKER_CONFIG') } })
}
async function ports(hosts) {
  const reservations = []
  try {
    for (const host of hosts) {
      const server = createServer()
      server.listen(0, host)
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
  const vaultNetwork = hosted ? ['--network', 'container:' + runner, '--label', 'cn.jiangxin.hosted=' + runner, '-e', 'PGPORT=5433'] : ['-p', '127.0.0.1::5432']
  await docker(['run', '--rm', '-d', '--name', vault, '--env-file', init, ...vaultNetwork, process.env.JX_DEVENV_PG_IMAGE || 'postgres:16-alpine',
    'postgres', ...(hosted ? ['-p', '5433', '-c', 'listen_addresses=127.0.0.1'] : []), '-c', 'log_statement=none', '-c', 'log_min_error_statement=panic'])
  vaultCreated = true
  await waitUntil(async () => { await docker(['exec', vault, 'pg_isready', '-h', '127.0.0.1', '-U', owner, '-d', db]); return true }, 60000)
  const binding = hosted ? '127.0.0.1:5433' : await docker(['port', vault, '5432/tcp'], { capture: true })
  const exposed = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1]
  if (!exposed) throw new Error('专库未绑定本机')
  const sql = `REVOKE ALL ON DATABASE ${db} FROM PUBLIC;\nCREATE ROLE ${tenant} LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT PASSWORD '${tenantPwd}';\nCREATE ROLE ${platform} LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT PASSWORD '${platformPwd}';\nGRANT CONNECT ON DATABASE ${db} TO ${tenant}, ${platform};\n`
  await docker(['exec', '-i', vault, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-U', owner, '-d', db], { input: sql })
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
  dockerEndpoint = dockerEnv.DOCKER_CONTEXT || !dockerEnv.DOCKER_HOST
    ? await run('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { environment: dockerEnv, capture: true })
    : dockerEnv.DOCKER_HOST
  if (!dockerEndpoint.startsWith('unix:///')) throw new Error('验收需要本机 Docker Unix socket')
  if (hosted) {
    const self = JSON.parse(await docker(['inspect', runner], {capture:true}))[0]
    const network = JSON.parse(await docker(['network','inspect',runner], {capture:true}))[0]
    if (self.Config.Hostname !== runner || self.Config.Labels['cn.jiangxin.hosted'] !== runner || !network.Internal || network.Labels['cn.jiangxin.hosted'] !== runner) throw new Error('验收容器身份不符')
  }
  const [identityPort, resourcePort, oauthPort] = await ports(['127.0.0.1', '127.0.0.1', '::1'])
  const issuer = (hosted ? 'https://' : 'http://') + '[::1]:' + oauthPort
  const resourceUrl = 'http://127.0.0.1:' + resourcePort + '/mcp'
  const identityOrigin = hosted ? 'https://127.0.0.1:47916' : 'http://127.0.0.1:' + identityPort
  const oauthEnv = { MOCK_OAUTH_HOST: '::1', MOCK_OAUTH_PORT: String(oauthPort), MOCK_OAUTH_LOG: join(state, 'mock-oauth.jsonl'), MOCK_OAUTH_CLIENT_ID: 'jx-pages', MOCK_OAUTH_CLIENT_SECRET: mockClientSecret,
    MOCK_OAUTH_REDIRECT_URIS: identityOrigin + '/connect/grant/callback/work-orders', MOCK_OAUTH_RS_ID: 'mock-resource',
    MOCK_OAUTH_RS_SECRET: resourceSecret, MOCK_OAUTH_RS_RESOURCE: resourceUrl, MOCK_OAUTH_RESOURCES: resourceUrl, MOCK_OAUTH_SCOPES: 'read', MOCK_OAUTH_USERS: 'alice,bob,carol' }
  if (hosted) {
    const { prepareHosted } = await import('./hosted/fixture.mjs')
    hostedFixture = await prepareHosted({ root, state, runner, run, docker, waitUntil, baseEnv, secretDir, identityOrigin, controller })
    hostedOauth = await hostedFixture.startOauth(oauthEnv, issuer)
  } else startMock('tools/mock-oauth/server.mjs', oauthEnv)
  startMock('tools/mock-connector/server.mjs', { ...(hosted && { NODE_EXTRA_CA_CERTS: hostedFixture.ca }), MOCK_CONNECTOR_PORT: String(resourcePort), MOCK_CONNECTOR_AUTH: 'oauth', MOCK_CONNECTOR_OAUTH_ISSUER: issuer,
      MOCK_CONNECTOR_OAUTH_CLIENT_ID: 'mock-resource', MOCK_CONNECTOR_OAUTH_CLIENT_SECRET: resourceSecret, MOCK_CONNECTOR_RESOURCE: resourceUrl, MOCK_CONNECTOR_LOG: join(state, 'mock-requests.jsonl') })
  await Promise.all([waitUntil(() => healthy(issuer, 'jiangxin-mock-oauth'), 10000), waitUntil(() => healthy(resourceUrl, 'jiangxin-mock-connector'), 10000)])
  step = '建立临时 PostgreSQL 凭据专库'
  const settings = await makeVault()
  const registration = { Id: 'work-orders', DisplayName: '工单服务', Resource: resourceUrl, Issuer: issuer, ClientId: 'jx-pages', ClientSecretRef: 'secretRef://platform/connections/work-orders/client', TokenEndpointAuthMethod: 'client_secret_basic', Scopes__0: 'read', AllowedInternalAddresses__0: '127.0.0.1', AllowedInternalAddresses__1: '::1' }
  const args = ['--Identity:Connections:LandingPath=/login/account/connections']
  for (const [name, value] of Object.entries(settings)) args.push('--Identity:Connections:Vault:' + name.replaceAll('__', ':') + '=' + value)
  for (const [name, value] of Object.entries(registration)) args.push('--Identity:Connections:Connectors:0:' + name.replaceAll('__', ':') + '=' + value)
  await secret(join(secretDir, 'connections-host.args'), args.join('\n') + '\n')
  env = { ...baseEnv, ...selectedEnv('JX_DEVENV_KUN_ROOT', 'JX_DEVENV_SKIP_BUILD', 'JX_DEVENV_BUILD_PAGES', 'JX_DEVENV_PG_IMAGE', 'JX_DEVENV_REDIS_IMAGE'),
    JX_DEVENV_STATE: state, JX_DEVENV_INSTANCE: instance, JX_DEVENV_IDENTITY_PORT: String(identityPort), JX_DEVENV_DOCKER_ENDPOINT: dockerEndpoint,
    QIAN_Logging__LogLevel__Default: 'Warning', 'QIAN_Logging__LogLevel__Microsoft.AspNetCore': 'Warning', QIAN_Logging__LogLevel__OpenIddict: 'Warning' }
  if (hosted) Object.assign(env, { JX_DEVENV_HOSTED_RUNNER: runner, JX_DEVENV_PG_PORT: '5432', JX_DEVENV_REDIS_PORT: '6379',
    NODE_EXTRA_CA_CERTS: hostedFixture.ca, SSL_CERT_FILE: hostedFixture.ca, NO_PROXY: '*', no_proxy: '*' })
  if (dockerEnv.DOCKER_CONFIG) env.JX_DEVENV_DOCKER_CONFIG = dockerEnv.DOCKER_CONFIG
  step = '构建并启动专用 Kun 平台和网关'
  console.log(step)
  upStarted = true
  await run(dev, ['up'], { environment: env, diagnose: true })
  step = '以两种运行时登录核对专库用途、只读权限和主密钥证明'
  const check = `SELECT EXISTS (SELECT FROM kun_identity_vault.purpose WHERE kind = 'kun.identity.connections.v1'
      AND db_name = current_database() AND tenant_login = 'jx_vault_tenant' AND platform_login = 'jx_vault_platform')
    AND has_table_privilege(current_user, 'kun_identity_vault.purpose', 'SELECT')
    AND NOT has_schema_privilege(current_user, 'kun_identity_vault', 'CREATE')
    AND NOT has_table_privilege(current_user, 'kun_identity_vault.purpose', 'INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER')
    AND EXISTS (SELECT FROM plugin_qian_config_secrets.master_key_checks WHERE key_id = 'pages')
    AND to_regclass('plugin_qian_config_secrets.secret_versions') IS NOT NULL;`
  for (const role of ['jx_vault_tenant', 'jx_vault_platform']) {
    const proof = await docker(['exec', '-i', vault, 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-U', role, '-d', 'connection_vault'], { input: check, capture: true })
    if (proof !== 't') throw new Error('专库用途、权限或密钥证明不符')
  }
  for (const file of ['connections-vault-migration', 'connections-host.args']) {
    try { await access(join(secretDir, file)); throw new Error('运行时仍挂一次性文件') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  console.log('真实 Kun 专库用途、两种只读登录、主密钥证明、平台、网关和工作空间种子已就绪。')
  step = '运行两个浏览器会话'
  const readState = async name => JSON.parse(await readFile(join(state, name), 'utf8'))
  const { issuer: identity, gatewayTls, clients } = await readState('endpoints.json')
  const { username, password } = (await readState('accounts.json')).demoAdmin
  const { tenantId, otherTenantId } = await readState('seed.json')
  if (!otherTenantId || otherTenantId === tenantId) throw new Error('隔离验收缺少第二个工作空间')
  const fixture = { identity, gatewayTls, clientId: clients.seed, username, password, tenantId, otherTenantId, oauth: issuer }
  if (hosted) {
    const { checkHosted } = await import('../../apps/console/tests/hosted-connections.mjs')
    await checkHosted(fixture, hostedFixture)
  } else {
    await run(process.execPath, [join(root, 'apps/console/tests/kun-connections.mjs'), ...(managementOnly ? ['--management-only'] : [])],
      { environment: { ...baseEnv, ...selectedEnv('PLAYWRIGHT_BROWSERS_PATH') }, input: JSON.stringify(fixture), report: true })
  }
} catch (error) {
  // 子进程可能处理浏览器凭据及回调，只对外输出受控的阶段和退出码。
  const code = /退出码 (\d+)$/.exec(error?.message ?? '')?.[1]
  if (hosted) {
    const locations = [...String(error.stack ?? '').matchAll(/\/(fixture|test-connections|authorization-server|config|hosted-connections)\.mjs:(\d+):\d+/g)].slice(0, 4).map(match => match[1] + '.mjs:' + match[2])
    const kind = ['EACCES','EROFS','ENOENT','EADDRNOTAVAIL','ECONNREFUSED','ERR_INVALID_ARG_TYPE'].includes(error.code) ? error.code : '未通过'
    console.error('托管验收定位 ' + [kind,...locations].join(' '))
  }
  console.error('连接器页面验收未完成：' + step + (code ? '，退出码 ' + code : ''))
  process.exitCode = 1
} finally {
  const clean = []
  if (hostedFixture) {
    try { await hostedFixture.close() } catch { process.exitCode = 1; console.error('清理托管验收容器失败。') }
  }
  if (hostedOauth) await hostedOauth.close()
  let hostsStopped = true
  if (upStarted) {
    try { await run(dev, ['down'], { environment: env, cleanup: true }) }
    catch { hostsStopped = false }
  }
  if (vaultCreated) clean.push(docker(['rm', '-f', vault], { cleanup: true }))
  for (const mock of mocks) {
    if (mock.exitCode === null && !mock.signalCode) {
      const closed = once(mock, 'exit')
      mock.kill('SIGTERM')
      clean.push(closed)
    }
  }
  const result = await Promise.allSettled(clean)
  try { if (hostedFixture) await hostedFixture.verifyHostLogs(state); await verifyLogs(state) } catch { console.error('本轮日志隐私检查失败，临时日志将清理。'); process.exitCode = 1 }
  if (upStarted && hostsStopped) {
    try { await run(dev, ['down', '--purge'], { environment: env, cleanup: true }) } catch { hostsStopped = false }
  }
  if (hostsStopped && result.every(entry => entry.status === 'fulfilled')) await rm(state, { recursive: true, force: true })
  else { console.error('临时验收环境还需清理，状态目录 ' + state); process.exitCode = 1 }
}
