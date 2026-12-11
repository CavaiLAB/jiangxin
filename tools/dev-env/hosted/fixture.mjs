import { spawn } from 'node:child_process'
import { createHash, createPublicKey, randomBytes, verify as verifySignature } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connect } from 'node:net'
import { createServer as tlsServer, connect as tlsConnect } from 'node:tls'
import { MockAuthorizationServer } from '../../mock-oauth/authorization-server.mjs'
import { loadConfig } from '../../mock-oauth/config.mjs'
import { fingerprint } from '../../mock-oauth/grants.mjs'

const publicOrigin = 'https://127.0.0.2:47917'
const id = /^[0-9a-f-]{36}$/i
const secret = (path, value) => writeFile(path, value, { mode: 0o600 })
const digest = (input) => createHash('sha256').update(input).digest('hex')

export async function prepareHosted({ root, state, runner, run, docker, waitUntil, baseEnv, secretDir, identityOrigin }) {
  const prefix = 'jx-devenv-connections-' + runner.slice('jx-hosted-'.length) + '-' + digest(state).slice(0, 12)
  const ca = join(secretDir, 'acceptance-root.crt')
  const key = join(secretDir, 'gateway-tls.key'),
    cert = join(secretDir, 'gateway-tls.crt')
  const csr = join(secretDir, 'loopback.csr'),
    caKey = join(secretDir, 'acceptance-root.key'),
    ext = join(secretDir, 'loopback.ext')
  const mount = join(secretDir, 'workspace-mount')
  await mkdir(join(mount, 'jiangxin/identity'), { recursive: true, mode: 0o700 })
  await secret(join(mount, 'jiangxin/identity/client-secret'), randomBytes(32).toString('base64url'))
  await run('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '3',
    '-subj',
    '/CN=JX ephemeral acceptance CA',
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-keyout',
    caKey,
    '-out',
    ca
  ])
  await run('openssl', [
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-subj',
    '/CN=localhost',
    '-keyout',
    key,
    '-out',
    csr
  ])
  await secret(
    ext,
    'subjectAltName=DNS:localhost,IP:127.0.0.1,IP:127.0.0.2,IP:::1\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n'
  )
  await run('openssl', [
    'x509',
    '-req',
    '-CA',
    ca,
    '-CAkey',
    caKey,
    '-CAcreateserial',
    '-in',
    csr,
    '-out',
    cert,
    '-days',
    '2',
    '-extfile',
    ext
  ])
  // Chromium 使用本轮临时 NSS，Node 与 .NET 各自在本进程信任同一临时根证书。
  const { setDefaultCACertificates, getCACertificates } = await import('node:tls')
  setDefaultCACertificates([...getCACertificates('default'), await readFile(ca, 'utf8')])
  const browserHome = join(state, 'chromium')
  const nss = join(browserHome, '.pki/nssdb')
  await mkdir(nss, { recursive: true })
  await run('certutil', ['-N', '--empty-password', '-d', 'sql:' + nss])
  await run('certutil', ['-A', '-d', 'sql:' + nss, '-n', 'JX ephemeral acceptance CA', '-t', 'C,,', '-i', ca])
  const labels = ['--label', 'cn.jiangxin.hosted=' + runner]
  const manifest = JSON.parse(await readFile(join(root, 'apps/web/managed/test-connectors.json'), 'utf8'))
  manifest.accountOrigin = identityOrigin
  const connectorFile = join(state, 'connectors.json')
  await writeFile(connectorFile, JSON.stringify(manifest), { mode: 0o444 })
  const instances = [],
    networks = [],
    markers = new Set(),
    issued = new Map(),
    oauthEvents = []
  const probe = 'jx-acceptance-' + randomBytes(12).toString('hex')
  let oauth, oauthClient, portal, stopped, edge
  function need(value, message) {
    if (!value) throw Object.assign(new Error(message), { safeDiagnostic: true })
  }
  const leak = new Error('实例或日志中出现凭据')
  async function scan(bytes) {
    for (const value of markers) if (bytes.includes(Buffer.from(value))) throw leak
    if (/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{12,}/.test(bytes.toString('latin1'))) throw leak
  }
  async function scanBlocks(blocks, witness) {
    const overlap = Math.max(8192, ...[...markers, witness].map((v) => Buffer.byteLength(v)))
    let tail = Buffer.alloc(0),
      seen = false
    for await (const part of blocks) {
      const data = Buffer.concat([tail, part])
      await scan(data)
      if (data.includes(witness)) seen = true
      tail = data.subarray(Math.max(0, data.length - overlap))
    }
    need(seen, '采样通道未读到本轮标记')
  }
  async function scanStream(child, witness, input) {
    const closed = once(child, 'close')
    child.stdin?.on('error', () => {})
    child.stdin?.end(input)
    try {
      await scanBlocks(child.stdout, witness)
    } catch (error) {
      child.kill()
      await closed
      throw error
    }
    const [exitCode] = await closed
    need(exitCode === 0, '实例文件或进程未完整读取')
  }
  const control = probe + '-split-check'
  markers.add(control)
  let foundSplit = false
  try {
    await scanBlocks([Buffer.from(probe), Buffer.from('-split-check')], probe)
  } catch (error) {
    if (error !== leak) throw error
    foundSplit = true
  }
  markers.delete(control)
  need(foundSplit, '分块扫描阳性对照失败')
  async function records(file) {
    const data = await readFile(file, 'utf8')
    return data
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  }
  return {
    origin: publicOrigin,
    ca,
    browserHome,
    probe,
    async startOauth(env, issuer) {
      oauthClient = { id: env.MOCK_OAUTH_CLIENT_ID, secret: env.MOCK_OAUTH_CLIENT_SECRET }
      markers.add(env.MOCK_OAUTH_CLIENT_SECRET)
      markers.add(env.MOCK_OAUTH_RS_SECRET)
      oauth = new MockAuthorizationServer(loadConfig({ ...env, MOCK_OAUTH_PORT: '0', MOCK_OAUTH_ISSUER: issuer }), {
        log: (entry) => oauthEvents.push(entry)
      })
      // 只在外部验收进程内保留每个随机授权码/令牌，以便逐字扫描。假服务自身仍只保存摘要。
      oauth.store.randomToken = () => {
        const value = randomBytes(32).toString('base64url')
        markers.add(value)
        issued.set(fingerprint(value), value)
        return value
      }
      await oauth.listen()
      // 假授权服务按自身配置公布 HTTPS 发行方。TLS 只终止在本轮回环，转发给仓库原有的授权处理器。
      edge = tlsServer({ key: await readFile(key), cert: await readFile(cert) }, (incoming) => {
        const upstream = connect({ host: '::1', port: oauth.server.address().port })
        incoming.pipe(upstream).pipe(incoming)
        for (const [a, b] of [
          [upstream, incoming],
          [incoming, upstream]
        ]) {
          a.on('error', () => b.destroy())
          a.on('close', () => b.destroy())
        }
      })
      edge.listen(Number(new URL(issuer).port), '::1')
      await once(edge, 'listening')
      const handShake = (servername, roots) =>
        new Promise((resolve) => {
          const socket = tlsConnect({
            host: '::1',
            port: new URL(issuer).port,
            servername,
            ca: roots,
            rejectUnauthorized: true
          })
          socket.once('secureConnect', () => {
            socket.end()
            resolve('ok')
          })
          socket.once('error', (error) => {
            socket.destroy()
            resolve(error.code)
          })
        })
      const trusted = await readFile(ca)
      need(
        (await handShake('localhost', trusted)) === 'ok' &&
          (await handShake('wrong-name.example.invalid', trusted)) === 'ERR_TLS_CERT_ALTNAME_INVALID' &&
          ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'SELF_SIGNED_CERT_IN_CHAIN'].includes(
            await handShake('localhost', [])
          ),
        'HTTPS 根证书或主机名校验不符'
      )
      return oauth
    },
    async startPortal(actors, gateway) {
      const allocations = []
      for (const [index, actor] of actors.entries()) {
        need(id.test(actor.person_id) && id.test(actor.tenant_id) && id.test(actor.membership_id), '缺成员信息')
        const name = runner + '-member-' + index,
          network = name + '-net'
        const ticket = join(state, 'instance-' + index + '.ticket'),
          startup = join(secretDir, 'instance-' + index + '.startup')
        await writeFile(ticket, randomBytes(40).toString('base64url'), { mode: 0o444 })
        await docker(['network', 'create', '--internal', ...labels, network])
        networks.push(network)
        await docker(['network', 'connect', '--alias', 'workspace-portal', network, runner])
        await docker([
          'run',
          '-d',
          '--name',
          name,
          '--network',
          network,
          ...labels,
          '--read-only',
          '--cap-drop',
          'ALL',
          '--security-opt',
          'no-new-privileges',
          '--tmpfs',
          '/tmp',
          '--tmpfs',
          '/state:exec,uid=1000,gid=1000,mode=700',
          '--tmpfs',
          '/run/instance:uid=1000,gid=1000,mode=700',
          '--mount',
          'type=bind,source=' + ticket + ',target=/run/secrets/workspace-ticket,readonly',
          '--mount',
          'type=bind,source=' + connectorFile + ',target=/etc/jiangxin/connectors.json,readonly',
          '-e',
          'JX_ACCEPTANCE_PROBE=' + probe + '-' + index,
          '-e',
          'JX_WORKSPACE_URL=' + publicOrigin + '/',
          '-e',
          'JX_MODEL_BROKER=http://workspace-portal:8081/model/',
          '-e',
          'JX_MODEL_TICKET_FILE=/run/secrets/workspace-ticket',
          process.env.JX_HOSTED_DSH_IMAGE
        ])
        instances.push(name)
        await waitUntil(async () => {
          const token = await docker(['exec', '-u', '1000', name, 'cat', '/run/instance/startup-token'], { capture: true })
          if (token.length < 16) return false
          await secret(startup, token)
          return true
        }, 100000)
        // 无敏感值的阳性对照证明扫描器确实读到了文件、实例标准输出和标准错误。
        await docker([
          'exec',
          '-u',
          '1000',
          name,
          'sh',
          '-ec',
          'printf "%s-file" "$JX_ACCEPTANCE_PROBE" > /state/workspace/.jx-scan; printf "%s-out\\n" "$JX_ACCEPTANCE_PROBE" > /proc/1/fd/1; printf "%s-err\\n" "$JX_ACCEPTANCE_PROBE" > /proc/1/fd/2'
        ])
        allocations.push({
          Tenant: actor.tenant_id,
          Subject: actor.person_id,
          Address: 'http://' + name + ':3180',
          TokenFile: startup,
          TicketFile: ticket
        })
      }
      const keys = join(state, 'data/workspace-keys')
      await mkdir(keys, { recursive: true, mode: 0o700 })
      const config = {
        Origin: publicOrigin,
        Issuer: identityOrigin + '/',
        Gateway: gateway,
        ClientId: 'jx-hosted-workspace',
        EdgeAddress: '127.0.0.1',
        RedisFile: join(secretDir, 'redis'),
        SecretsRoot: mount,
        ProtectionKeys: keys,
        BrokerPort: 8081,
        Connectors: [{ Id: 'work-orders', ModelTools: ['whoami'] }],
        Instances: allocations
      }
      const args = Object.entries({
        'Kestrel:Endpoints:Browser:Url': publicOrigin,
        'Kestrel:Endpoints:Browser:Certificate:Path': cert,
        'Kestrel:Endpoints:Browser:Certificate:KeyPath': key,
        'Kestrel:Endpoints:Broker:Url': 'http://0.0.0.0:8081'
      }).map(([k, v]) => '--' + k + '=' + v)
      const settings = join(state, 'appsettings.json')
      await secret(
        settings,
        JSON.stringify({
          Workspace: config,
          Logging: { LogLevel: { Default: 'Warning', 'Microsoft.AspNetCore': 'Warning' } }
        })
      )
      portal = spawn('dotnet', [join(root, 'services/workspace/bin/Release/net10.0/Workspace.dll'), ...args], {
        cwd: state,
        env: { ...baseEnv, SSL_CERT_FILE: ca, NO_PROXY: '*', no_proxy: '*' },
        stdio: 'ignore'
      })
      stopped = once(portal, 'exit')
      await waitUntil(async () => (await fetch(publicOrigin + '/healthz')).ok, 30000)
    },
    async audit(actor) {
      const sql = await readFile(
        join(process.env.JX_DEVENV_KUN_ROOT, 'tests/Kun.Identity.Server.Tests/connection-vault-cache-audit.sql'),
        'utf8'
      )
      return docker(
        [
          'exec',
          '-i',
          prefix + '-pg',
          'psql',
          '-XAtq',
          '-v',
          'tenant=' + actor.tenant_id,
          '-v',
          'member=' + actor.membership_id,
          '-v',
          'connector=work-orders',
          '-U',
          'jx_admin',
          '-d',
          'jiangxin'
        ],
        { input: sql, capture: true }
      )
    },
    async modelCount() {
      return (await records(join(state, 'logs/mock-model-requests.jsonl'))).length
    },
    async verifyRound(since, expected) {
      const rows = (await records(join(state, 'logs/mock-model-requests.jsonl'))).slice(since)
      const tool = rows.findIndex(
        (r) =>
          r.decision?.reason === 'mock-call' &&
          r.decision.tool === 'mcp__work-orders__whoami' &&
          r.tools?.includes('mcp__work-orders__whoami')
      )
      need(
        tool >= 0 &&
          rows
            .slice(tool + 1)
            .some(
              (r) => r.decision?.reason === 'mock-call-done' && r.lastRole === 'tool' && r.lastToolText?.includes(expected)
            ),
        '假模型未收到指定工具的实际返回值'
      )
    },
    async failRefresh(subject) {
      const latest = oauthEvents.findLast((e) => e.subject === subject && e.accessFingerprint)
      need(latest && oauth.store.expire(latest.accessFingerprint) === 'access', '没有最新假访问令牌')
      need(!oauth.faults.set({ refresh: 'unavailable', count: 1 }), '注入刷新故障失败')
    },
    async retryReady(actor) {
      await waitUntil(async () => {
        const sql =
          "SELECT refresh_retry_after IS NOT NULL AND refresh_retry_after <= now() FROM plugin_kun_identity.connection_grants WHERE tenant_id=:'tenant' AND membership_id=:'member'::uuid AND connector_id='work-orders' AND status='active';"
        return (
          (await docker(
            [
              'exec',
              '-i',
              prefix + '-pg',
              'psql',
              '-XAtq',
              '-v',
              'ON_ERROR_STOP=1',
              '-v',
              'tenant=' + actor.tenant_id,
              '-v',
              'member=' + actor.membership_id,
              '-U',
              'jx_admin',
              '-d',
              'jiangxin'
            ],
            { input: sql, capture: true }
          )) === 't'
        )
      }, 40000)
    },
    async revokeAtIssuer(subject) {
      const last = oauthEvents.findLast((e) => e.subject === subject && e.newRefreshFingerprint)
      need(last && issued.has(last.newRefreshFingerprint), '没有最新假授权')
      const response = await fetch(oauth.issuer + '/revoke', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(oauthClient.id + ':' + oauthClient.secret).toString('base64')
        },
        body: new URLSearchParams({ token: issued.get(last.newRefreshFingerprint), token_type_hint: 'refresh_token' })
      })
      need(response.ok, '假授权服务器吊销失败')
    },
    async subjects() {
      let data
      try {
        data = await readFile(join(state, 'mock-requests.jsonl'), 'utf8')
      } catch (error) {
        if (error.code === 'ENOENT') return []
        throw error
      }
      return data
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((row) => JSON.parse(row))
        .filter((row) => row.tool === 'whoami' && row.subject)
        .map((row) => row.subject)
    },
    refreshFailures() {
      return oauthEvents.filter((e) => e.fault === 'refresh' && e.status === 503).length
    },
    async collectSessions(actors, cookies, gateway) {
      const metadata = await fetch(identityOrigin + '/.well-known/openid-configuration').then((r) => r.json())
      need(new URL(metadata.jwks_uri).origin === identityOrigin, '签名公钥的源不符')
      const jwks = await fetch(metadata.jwks_uri).then((r) => r.json())
      const redis = prefix + '-redis'
      need(
        cookies.length === actors.length &&
          cookies.every((s) => typeof s === 'string' && s.length > 16) &&
          new Set(cookies).size === actors.length,
        '工作区真实会话不足'
      )
      for (const [i, sid] of cookies.entries()) {
        const k = 'kun:workspace:{sessions}:s:' + digest(sid).toUpperCase()
        const payload = await docker(['exec', redis, 'redis-cli', '--raw', 'hget', k, 'payload'], { capture: true })
        const doc = JSON.parse(payload),
          access = doc.AccessToken ?? doc.accessToken
        need(typeof access === 'string' && access.split('.').length === 3, '没有可校验的成员访问令牌')
        const [head, body, signature] = access.split('.')
        const header = JSON.parse(Buffer.from(head, 'base64url')),
          claims = JSON.parse(Buffer.from(body, 'base64url'))
        const key = jwks.keys.find((k) => k.kid === header.kid && k.kty === 'RSA')
        need(
          header.alg === 'RS256' &&
            key &&
            verifySignature(
              'RSA-SHA256',
              Buffer.from(head + '.' + body),
              createPublicKey({ key, format: 'jwk' }),
              Buffer.from(signature, 'base64url')
            ) &&
            claims.iss === metadata.issuer &&
            [claims.aud].flat().includes(gateway) &&
            claims.tenant_id === actors[i].tenant_id &&
            claims.sub === actors[i].person_id &&
            claims.membership_id === actors[i].membership_id,
          '访问令牌与浏览器的实际成员不符'
        )
        markers.add(access)
        for (const [name, value] of Object.entries(doc))
          if (/token$/i.test(name) && typeof value === 'string' && value.length > 15) markers.add(value)
      }
    },
    scan,
    async verifyInstances() {
      for (const subject of ['alice', 'bob', 'carol']) {
        need(
          oauthEvents.some(
            (e) => e.subject === subject && issued.has(e.accessFingerprint) && issued.has(e.newRefreshFingerprint)
          ),
          '缺少一个假账号的两种令牌样本'
        )
      }
      for (const [index, name] of instances.entries()) {
        const mark = probe + '-' + index
        const conf = JSON.parse(await docker(['inspect', name], { capture: true }))[0]
        need(
          conf.HostConfig.ReadonlyRootfs &&
            Object.keys(conf.NetworkSettings.Networks).length === 1 &&
            conf.Mounts.filter((x) => x.Type === 'bind').every(
              (x) => !x.RW && ['/etc/jiangxin/connectors.json', '/run/secrets/workspace-ticket'].includes(x.Destination)
            ),
          '实例挂载或网络不符'
        )
        const nw = JSON.parse(await docker(['network', 'inspect', networks[index]], { capture: true }))[0]
        need(
          nw.Internal &&
            nw.Labels['cn.jiangxin.hosted'] === runner &&
            Object.values(nw.Containers)
              .map((c) => c.Name)
              .sort()
              .join('|') === [runner, name].sort().join('|'),
          '实例私网含额外对端'
        )
        const envBytes = Buffer.from(conf.Config.Env.join('\n'))
        need(envBytes.includes(mark), '实例环境采样不符')
        await scan(envBytes)
        const exec = (args, input) =>
          scanStream(
            spawn('docker', ['--host', 'unix:///var/run/docker.sock', 'exec', '-i', '-u', '1000', name, ...args], {
              env: baseEnv,
              stdio: ['pipe', 'pipe', 'ignore']
            }),
            input ? mark : mark + '-file',
            input
          )
        await exec(['node', '-'], await readFile(join(root, 'tools/dev-env/hosted/inspect-processes.cjs')))
        await exec(['tar', '-c', '/state', '/tmp', '/run/instance', '/run/secrets', '/etc/jiangxin', '/dev/shm'])
      }
    },
    async close() {
      edge?.close()
      if (portal && portal.exitCode === null) {
        portal.kill('SIGTERM')
        await stopped
      }
      for (const [index, name] of instances.entries()) {
        await docker(['stop', '--time', '8', name], { cleanup: true })
        const logs = Buffer.from(await docker(['logs', name], { capture: true, diagnose: true, cleanup: true }))
        const mark = probe + '-' + index
        need(logs.includes(mark + '-out') && logs.includes(mark + '-err'), '实例日志采样不全')
        await scan(logs)
        await docker(['rm', '-v', name], { cleanup: true })
      }
      for (const network of networks.reverse()) {
        await docker(['network', 'disconnect', network, runner], { cleanup: true })
        await docker(['network', 'rm', network], { cleanup: true })
      }
    },
    async verifyHostLogs(directory) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name)
        if (entry.isDirectory() && ['jobs', 'logs'].includes(entry.name)) await this.verifyHostLogs(path)
        if (entry.isFile() && /\.(?:jsonl|log)$/.test(entry.name)) await scan(await readFile(path))
      }
    }
  }
}
