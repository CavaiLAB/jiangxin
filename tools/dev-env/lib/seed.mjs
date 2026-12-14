#!/usr/bin/env node
// 本机开发环境的种子数据，由 dev-env.sh up 在平台宿主和网关都就绪以后调用：
//   1. 平台运营完成首登：换掉引导口令；
//   2. 开一个演示工作空间和它的管理员，管理员也完成首登；
//   3. 配一个模型上游指向本机假模型，建两条对话模型并向演示工作空间开放；
//   4. 自查：用演示管理员的身份经网关列开放的模型、问一句话，答复应当来自假模型。
//
// 平台运营调运营接口用访问令牌（Bearer）经网关：登录用这套环境登记的种子客户端（不带密钥的公开客户端，登记的资源就是网关受众），
// 和桌面端一样走授权码加 PKCE，确认页上的「允许」用身份服务的接口提交。用完就吊销刷新令牌。
//
// 可以重跑：做过的步骤记在状态目录的 seed.json 里（里面没有口令），模型与上游以平台上现有的为准。
// 口令在运行时随机生成，写进状态目录的 accounts.json（权限 0600），不打印、不写日志。
//
// 用法：node seed.mjs <状态目录>。连接器验收在自己的临时实例里加 --connector-isolation，复用测试管理员开通第二个租户。

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const STATE = process.argv[2]
if (!STATE) {
  console.error('用法：seed.mjs <状态目录>')
  process.exit(2)
}
const isolatedConnector = process.argv[3] === '--connector-isolation'
if (isolatedConnector && (!existsSync(join(STATE, 'instance')) || !/^connections-[0-9a-f]{16}$/.test(readFileSync(join(STATE, 'instance'), 'utf8').trim()))) {
  throw new Error('连接器的第二工作空间只能建在本次独立验收实例。')
}
const ENDPOINTS = JSON.parse(readFileSync(join(STATE, 'endpoints.json'), 'utf8'))
const ACCOUNTS_FILE = join(STATE, 'accounts.json')
const PROGRESS_FILE = join(STATE, 'seed.json')
const BOOTSTRAP_PASSWORD_FILE = join(STATE, 'secrets', 'bootstrap-operator-password')

const ISSUER = new URL(ENDPOINTS.issuer)
const GATEWAY = new URL(ENDPOINTS.gateway)
const SEED_CLIENT = ENDPOINTS.clients.seed
const TENANT = ENDPOINTS.tenant
const UPSTREAM = ENDPOINTS.upstream
const MODELS = ENDPOINTS.models
const OPERATOR = ENDPOINTS.operator
const DEMO_ADMIN = ENDPOINTS.demoAdmin

/** 读一个 JSON 文件，没有就给缺省值。 */
function readJson(file, fallback) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback
}

/** 先写临时文件再换名，权限 0600。 */
function writePrivate(file, value) {
  const temporary = `${file}.tmp-${process.pid}`
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, file)
}

const accounts = readJson(ACCOUNTS_FILE, {})
const progress = readJson(PROGRESS_FILE, {})
const saveAccounts = () => writePrivate(ACCOUNTS_FILE, accounts)
const saveProgress = () => writePrivate(PROGRESS_FILE, progress)

/** 随机口令：大小写字母、数字和符号都有，28 位。 */
const newPassword = () => `Jx7-${randomBytes(12).toString('hex')}`

/** 时间有序的 UUID（第 7 版），开户时给管理员的成员编号用。 */
function uuidv7() {
  const bytes = randomBytes(16)
  let ms = BigInt(Date.now())
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = Number(ms & 0xffn)
    ms >>= 8n
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const parse = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** 出错时只带状态码和错误码，不带请求体与令牌。 */
function failure(what, status, body) {
  const code = body && typeof body === 'object' ? body.code ?? body.error ?? body.title : undefined
  return new Error(`${what}：平台答了 ${status}${code ? `（${code}）` : ''}`)
}

/** 只认一个源的浏览器：自己记 Cookie，不跟随重定向。身份服务的账号接口、确认页的接口都要它带着 Cookie。 */
class Browser {
  #cookies = new Map()

  async fetch(url, init = {}) {
    const headers = new Headers(init.headers)
    if (this.#cookies.size > 0) headers.set('cookie', [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; '))
    const response = await fetch(url, { ...init, headers, redirect: 'manual' })
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';')
      const index = pair.indexOf('=')
      if (index <= 0) continue
      const name = pair.slice(0, index).trim()
      const value = pair.slice(index + 1).trim()
      const gone = value === '' || attributes.some((item) => /^\s*max-age=(0|-)/i.test(item))
        || attributes.some((item) => /^\s*expires=/i.test(item) && Date.parse(item.slice(item.indexOf('=') + 1)) < Date.now())
      if (gone) this.#cookies.delete(name)
      else this.#cookies.set(name, value)
    }
    return response
  }

  /** 身份服务的写接口：每次先取防伪令牌，请求体是 JSON。 */
  async post(path, body) {
    const csrf = await this.fetch(new URL('api/identity/csrf', ISSUER))
    const token = parse(await csrf.text())
    if (csrf.status !== 200 || typeof token?.header !== 'string') throw failure('取防伪令牌', csrf.status, token)
    const response = await this.fetch(new URL(path, ISSUER), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [token.header]: token.token },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: parse(await response.text()) }
  }

  /** 用完结束这份浏览器会话（会话中心的吊销接口），免得反复跑以后占满这个人的并发名额。成不成都不影响种子数据。 */
  async endSession() {
    const listed = await this.fetch(new URL('api/identity/sessions', ISSUER))
    const body = parse(await listed.text())
    const current = Array.isArray(body?.sessions) ? body.sessions.find((item) => item.current === true) : undefined
    if (current !== undefined) await this.post(`api/identity/sessions/${current.id}:revoke`, {})
  }
}

/**
 * 在身份服务的账号接口上用口令登录（登录页走的也是这几个接口）：要求改口令就换成 newPassword，要求选工作空间就选 tenantId。
 * @returns {Promise<{ ok: true, first: string } | { ok: false, status: number }>}
 */
async function passwordLogin(browser, { identifier, password, newPassword: next, tenantId }) {
  // 单企业模式下普通登录会自动进入默认企业。只有平台运营种子请求独立的平台会话。
  const operator = identifier === OPERATOR.username && tenantId === undefined
  let reply = await browser.post('api/identity/login', {
    client_id: SEED_CLIENT, identifier, password, tenant_id: tenantId ?? null, ...(operator && { platform_login: true }),
  })
  if (reply.status !== 200) return { ok: false, status: reply.status }
  const first = reply.body.status
  for (let step = 0; step < 3 && reply.body.status !== 'authenticated'; step += 1) {
    if (reply.body.status === 'password_change_required') {
      if (next === undefined) throw new Error(`${identifier} 要求先改口令`)
      reply = await browser.post('api/identity/login/password', { ticket: reply.body.ticket, new_password: next })
    } else if (reply.body.status === 'selection_required') {
      const choices = Array.isArray(reply.body.choices) ? reply.body.choices : []
      // 首次初始化会把平台运营同时绑定到默认企业，列表第一项可能是企业身份。
      const choice = choices.find((item) => tenantId === undefined ? item.platform === true : item.tenant_id === tenantId)
      if (choice === undefined) throw new Error(`${identifier} 的工作空间里没有要选的那一个`)
      reply = await browser.post('api/identity/login/select', { ticket: reply.body.ticket, membership_id: choice.membership_id })
    } else {
      throw new Error(`登录状态不认识：${String(reply.body.status)}`)
    }
    if (reply.status !== 200) throw failure(`${identifier} 登录`, reply.status, reply.body)
  }
  if (reply.body.status !== 'authenticated') throw new Error(`${identifier} 登录没有走完（${String(reply.body.status)}）`)
  return { ok: true, first }
}

/** 已登录的浏览器替种子客户端走一次授权码加 PKCE：确认页上点「允许」（用接口提交），换来访问令牌和刷新令牌。 */
async function authorize(browser) {
  const verifier = randomBytes(32).toString('base64url')
  const redirect = `http://127.0.0.1:${49152 + Math.floor(Math.random() * 16000)}/callback`
  const url = new URL('connect/authorize', ISSUER)
  url.search = new URLSearchParams({
    client_id: SEED_CLIENT,
    redirect_uri: redirect,
    response_type: 'code',
    scope: 'openid offline_access kun.api',
    state: randomBytes(16).toString('base64url'),
    nonce: randomBytes(16).toString('base64url'),
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString()
  const asked = await browser.fetch(url)
  await asked.body?.cancel()
  const consentAt = asked.headers.get('location') ?? ''
  if (asked.status !== 302 || !consentAt.startsWith('/login/consent?')) throw failure('授权请求没有到确认页', asked.status)
  const consent = new URL(consentAt, ISSUER)
  const flow = consent.searchParams.get('flow') ?? ''
  const shownResponse = await browser.fetch(new URL(`connect/consent?flow=${encodeURIComponent(flow)}`, ISSUER))
  const shown = parse(await shownResponse.text())
  if (shownResponse.status !== 200 || shown?.client?.id !== SEED_CLIENT) throw failure('读确认页的请求', shownResponse.status, shown)
  const decided = await browser.post('connect/consent', { flow, decision: 'allow' })
  if (decided.status !== 200) throw failure('确认页点「允许」', decided.status, decided.body)
  const resumed = await browser.fetch(new URL(consent.searchParams.get('return_url') ?? '', ISSUER))
  await resumed.body?.cancel()
  const back = resumed.headers.get('location') ?? ''
  if (resumed.status !== 302 || !back.startsWith(`${redirect}?`)) throw failure('确认以后没有回到回调地址', resumed.status)
  const code = new URL(back).searchParams.get('code')
  const exchanged = await fetch(new URL('connect/token', ISSUER), {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: SEED_CLIENT, code: code ?? '', redirect_uri: redirect, code_verifier: verifier }),
  })
  const tokens = parse(await exchanged.text())
  if (exchanged.status !== 200 || typeof tokens?.access_token !== 'string') throw failure('换令牌', exchanged.status, tokens)
  return { access: tokens.access_token, refresh: tokens.refresh_token }
}

/** 吊销刷新令牌：种子客户端在身份服务里那一份会话随之结束。成不成都不影响种子数据。 */
async function revoke(tokens) {
  if (typeof tokens?.refresh !== 'string') return
  await fetch(new URL('connect/revocation', ISSUER), {
    method: 'POST',
    body: new URLSearchParams({ token: tokens.refresh, token_type_hint: 'refresh_token', client_id: SEED_CLIENT }),
  }).then((response) => response.body?.cancel(), () => {})
}

/** 经网关调一个接口：只带访问令牌。写模型目录要带幂等键。 */
async function api(token, method, path, body, { idempotent = false } = {}) {
  const headers = { authorization: `Bearer ${token}`, accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (idempotent) headers['idempotency-key'] = randomUUID()
  const response = await fetch(new URL(path, GATEWAY), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: parse(await response.text()) }
}

async function expectStatus(promise, expected, what) {
  const reply = await promise
  if (!expected.includes(reply.status)) throw failure(what, reply.status, reply.body)
  return reply.body
}

// ---------------------------------------------------------------------------------------------

async function seedOperator() {
  accounts.operator ??= {
    username: OPERATOR.username,
    password: newPassword(),
    role: '平台运营（平台超管）：管理端、租户运营、模型服务',
  }
  saveAccounts()
  const browser = new Browser()
  if (!progress.operatorReady) {
    // 首登：用引导口令登录、换成新口令。上次换到一半时新口令可能已经生效，就直接用新口令。
    const initial = existsSync(BOOTSTRAP_PASSWORD_FILE) ? readFileSync(BOOTSTRAP_PASSWORD_FILE, 'utf8').trim() : undefined
    let done = initial === undefined ? { ok: false, status: 0 } : await passwordLogin(browser, { identifier: OPERATOR.username, password: initial, newPassword: accounts.operator.password })
    if (!done.ok) done = await passwordLogin(browser, { identifier: OPERATOR.username, password: accounts.operator.password })
    if (!done.ok) throw failure('平台运营首登', done.status)
    progress.operatorReady = true
    saveProgress()
    // 引导口令已经作废，文件不再留着。
    rmSync(BOOTSTRAP_PASSWORD_FILE, { force: true })
    console.log('  平台运营：首登完成，口令已换成新生成的')
  } else {
    const done = await passwordLogin(browser, { identifier: OPERATOR.username, password: accounts.operator.password })
    if (!done.ok) throw failure('平台运营登录', done.status)
  }
  return browser
}

async function seedWorkspace(token) {
  accounts.demoAdmin ??= {
    username: DEMO_ADMIN.username,
    password: newPassword(),
    initialPassword: newPassword(),
    role: `「${TENANT.name}」的管理员：桌面端登录、工作空间里的事`,
    tenant: { code: TENANT.code, name: TENANT.name },
  }
  saveAccounts()
  if (progress.adminSubjectId === undefined) {
    const found = await api(token, 'POST', 'api/tenancy/admin-accounts:lookup', { identifier: DEMO_ADMIN.username })
    if (found.status === 200 && typeof found.body?.subjectId === 'string') {
      progress.adminSubjectId = found.body.subjectId
    } else {
      const created = await expectStatus(api(token, 'POST', 'api/tenancy/admin-accounts', {
        displayName: DEMO_ADMIN.displayName, identifierKind: 'username', identifier: DEMO_ADMIN.username, initialPassword: accounts.demoAdmin.initialPassword,
      }), [201], '新建演示工作空间的管理员')
      progress.adminSubjectId = created.subjectId
    }
    saveProgress()
  }
  await ensureWorkspace(token, TENANT, 'tenantId', 'tenantActive', accounts.demoAdmin.initialPassword)
  if (isolatedConnector) {
    // 对未验联系方式的用户名账号，Kun 在指定管理员时要求初始口令。两个租户都在本次临时账号首登前创建。
    if (!progress.otherTenantId && !accounts.demoAdmin.initialPassword) throw new Error('第二工作空间需要本次环境初建的测试管理员')
    await ensureWorkspace(token, { code: 'connectorother', name: '连接验收乙' }, 'otherTenantId', 'otherTenantActive', accounts.demoAdmin.initialPassword)
  }
}

async function ensureWorkspace(token, workspace, idField, activeField, initialPassword) {
  if (progress[idField] === undefined) {
    const list = await expectStatus(api(token, 'GET', 'api/tenancy/tenants?take=100'), [200], '列工作空间')
    const items = Array.isArray(list?.items) ? list.items : Array.isArray(list) ? list : []
    const existing = items.find((item) => item.code === workspace.code)
    if (existing !== undefined) {
      progress[idField] = existing.id
    } else {
      const opened = await expectStatus(api(token, 'POST', 'api/tenancy/tenants', {
        code: workspace.code,
        name: workspace.name,
        administrator: { membershipId: uuidv7(), subjectId: progress.adminSubjectId, initialPassword },
      }), [201], '开测试工作空间')
      progress[idField] = opened.id
    }
    saveProgress()
  }
  if (!progress[activeField]) {
    const tenant = await expectStatus(api(token, 'GET', `api/tenancy/tenants/${progress[idField]}`), [200], '读测试工作空间')
    if (tenant?.status !== 'active') {
      const active = await expectStatus(api(token, 'POST', `api/tenancy/tenants/${progress[idField]}:activate`, {}), [200], '激活测试工作空间')
      if (active?.status !== 'active') throw new Error(`测试工作空间没有激活（${String(active?.status)}）`)
    }
    progress[activeField] = true
    saveProgress()
    console.log(`  工作空间：「${workspace.name}」（代码 ${workspace.code}）已开通并激活，管理员 ${DEMO_ADMIN.username}`)
  }
}

async function seedModels(token) {
  const upstreams = await expectStatus(api(token, 'GET', 'api/model-gateway/upstreams'), [200], '列模型上游')
  const upstream = (Array.isArray(upstreams) ? upstreams : []).find((item) => item.id === UPSTREAM.id)
  if (upstream === undefined) {
    await expectStatus(api(token, 'POST', 'api/model-gateway/upstreams', {
      id: UPSTREAM.id, label: UPSTREAM.label, provider: 'openai-compatible', baseUrl: UPSTREAM.baseUrl, credentialRef: null, revision: 0,
    }, { idempotent: true }), [204], '登记模型上游')
    console.log(`  模型上游：${UPSTREAM.id} → ${UPSTREAM.baseUrl}`)
  } else if (upstream.baseUrl !== UPSTREAM.baseUrl) {
    // 假模型这次换了端口：平台上登记的地址跟着改，和环境 overlay 里批准的出口保持一致。
    await expectStatus(api(token, 'PUT', `api/model-gateway/upstreams/${UPSTREAM.id}`, {
      id: UPSTREAM.id, label: upstream.label, provider: 'openai-compatible', baseUrl: UPSTREAM.baseUrl, credentialRef: null, revision: upstream.revision,
    }, { idempotent: true }), [204], '改模型上游的地址')
    console.log(`  模型上游：${UPSTREAM.id} 的地址改成 ${UPSTREAM.baseUrl}`)
  }
  for (const model of MODELS) {
    const current = await expectStatus(api(token, 'GET', 'api/model-gateway/models'), [200], '列模型')
    let row = (Array.isArray(current) ? current : []).find((item) => item.name === model.name)
    if (row === undefined) {
      await expectStatus(api(token, 'POST', 'api/model-gateway/models', {
        name: model.name, label: model.label, upstreamId: UPSTREAM.id, remoteName: model.remoteName, kind: 'chat', capacity: model.capacity,
        allTenants: false, tenants: ENDPOINTS.clients.workspace ? [progress.tenantId, progress.otherTenantId] : [progress.tenantId], revision: 0,
      }, { idempotent: true }), [204], `建模型 ${model.name}`)
      const after = await expectStatus(api(token, 'GET', 'api/model-gateway/models'), [200], '列模型')
      row = after.find((item) => item.name === model.name)
    }
    if (row?.enabled !== true) {
      await expectStatus(api(token, 'POST', `api/model-gateway/models/${model.name}:enable`, { revision: row?.revision ?? 1 }, { idempotent: true }), [204], `开放模型 ${model.name}`)
      console.log(`  模型：${model.name}（${model.label}，上游的 ${model.remoteName}）已开放给「${TENANT.name}」`)
    }
  }
}

async function seedAdminLogin() {
  const browser = new Browser()
  if (!progress.adminReady) {
    let done = accounts.demoAdmin.initialPassword === undefined ? { ok: false, status: 0 }
      : await passwordLogin(browser, { identifier: DEMO_ADMIN.username, password: accounts.demoAdmin.initialPassword, newPassword: accounts.demoAdmin.password, tenantId: progress.tenantId })
    if (!done.ok) done = await passwordLogin(browser, { identifier: DEMO_ADMIN.username, password: accounts.demoAdmin.password, tenantId: progress.tenantId })
    if (!done.ok) throw failure('演示管理员首登', done.status)
    progress.adminReady = true
    saveProgress()
    delete accounts.demoAdmin.initialPassword
    saveAccounts()
    console.log('  演示管理员：首登完成，口令已换成新生成的')
  } else {
    const done = await passwordLogin(browser, { identifier: DEMO_ADMIN.username, password: accounts.demoAdmin.password, tenantId: progress.tenantId })
    if (!done.ok) throw failure('演示管理员登录', done.status)
  }
  return browser
}

/** 自查：演示管理员经网关列开放的模型、读工作空间的名字、问一句话。和桌面端拿到的是同一种访问令牌。 */
async function selfCheck(browser) {
  const tokens = await authorize(browser)
  try {
    const visible = await expectStatus(api(tokens.access, 'GET', 'api/models/available'), [200], '演示管理员列开放的模型')
    const names = (Array.isArray(visible) ? visible : []).map((item) => item.name).sort()
    const wanted = MODELS.map((item) => item.name).sort()
    if (JSON.stringify(names) !== JSON.stringify(wanted)) throw new Error(`演示管理员看到的模型不对：${names.join('、') || '（没有）'}`)
    const shell = await expectStatus(api(tokens.access, 'GET', 'api/capabilities/shell'), [200], '读外壳目录')
    if (shell?.tenant?.id !== progress.tenantId) throw new Error('外壳目录里的工作空间不是演示工作空间')
    const reply = await expectStatus(api(tokens.access, 'POST', 'api/models/v1/chat/completions', {
      model: MODELS[0].name, messages: [{ role: 'user', content: '你好' }], stream: false,
    }), [200], '经网关问一句话')
    const text = reply?.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.includes('本机假模型')) throw new Error('对话的答复不是假模型给的')
    progress.checkedAt = new Date().toISOString()
    saveProgress()
    console.log(`  自查：演示管理员经网关看得到 ${names.join('、')}，工作空间「${String(shell.tenant.name)}」，问一句话收到假模型的答复`)
  } finally {
    await revoke(tokens)
  }
}

async function main() {
  console.log('种子数据：')
  const operatorBrowser = await seedOperator()
  const operatorTokens = await authorize(operatorBrowser)
  try {
    await seedWorkspace(operatorTokens.access)
    await seedModels(operatorTokens.access)
  } finally {
    await revoke(operatorTokens)
    await operatorBrowser.endSession().catch(() => {})
  }
  const adminBrowser = await seedAdminLogin()
  try {
    await selfCheck(adminBrowser)
  } finally {
    await adminBrowser.endSession().catch(() => {})
  }
}

main().catch((error) => {
  console.error(`种子数据没有做完：${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
