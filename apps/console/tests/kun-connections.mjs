// 在一次性的本机 Kun 环境里验收两个产品入口。浏览器之间不共享 Cookie，不录网络轨迹或截图。
import { randomBytes, randomUUID } from 'node:crypto'
import { chromium, expect } from '@playwright/test'
import oidc from '../../desktop/src/account/oidc.js'
import pkce from '../../desktop/src/account/pkce.js'
import loopback from '../../desktop/src/account/loopback.js'
import messages from '../../desktop/src/account/messages.js'

const managementOnly = process.argv.includes('--management-only')
const connector = { id: 'work-orders', name: '工单服务' }
const accountPath = '/login/account/connections'
const adminPath = '/admin/?section=connectors'
const chunks = []
for await (const chunk of process.stdin) chunks.push(chunk)
const fixture = JSON.parse(Buffer.concat(chunks).toString())
const account = { username: fixture.username, password: fixture.password }
function localOrigin(input, protocol) {
  const url = new URL(input)
  if (url.protocol !== protocol || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password) throw new Error('验收只使用本机测试服务')
  return url.origin
}
const identity = localOrigin(fixture.identity, 'http:')
const gateway = localOrigin(fixture.gatewayTls, 'https:')
const oauth = localOrigin(fixture.oauth, 'http:')
const browserOrigins = new Set([identity, gateway, oauth])
if (new Set([...browserOrigins].map(origin => new URL(origin).hostname)).size !== 3) throw new Error('浏览器的身份服务、网关和假授权服务器必须分别使用不同的主机名。')
const oauthRequests = []
const password = () => 'Jx7-' + randomBytes(16).toString('hex')
const member = { username: 'u' + randomBytes(6).toString('hex'), displayName: '连接验收成员', initialPassword: password(), password: password() }
const goAccount = page => page.goto(identity + accountPath)
const goAdmin = page => page.goto(gateway + adminPath)
const command = (page, label) => page.getByRole('button', { name: label, exact: true })
const named = (page, label) => command(page, label + ' · ' + connector.name)
let stage = '启动本机浏览器'
let browser
const httpFailures = new Set()
const where = async page => page.evaluate(() => {
  const text = document.body?.textContent ?? ''
  const known = ['平台尚未登记连接器。', '用量暂不可用。', '连接器或成员连接不存在', '正在核对工作空间。', '需要本工作空间的连接器管理权限。', '连接器服务暂时不可用', '暂时无法加载', '正在读取工作空间的连接器。', '工作空间连接器', '请重新登录', '账号会话已过期', '这个工作空间尚未开放连接器。', '连接状态', '连接未完成', '拒绝或取消了授权', '登录管理端']
  return known.filter(label => text.includes(label)).join('、')
}).catch(() => '')
let adminList = ''

const routes = new Map([
  ['/auth/login', '网关登录'], ['/auth/callback', '网关回调'], ['/auth/session', '网关会话'], ['/auth/csrf', '网关防伪'],
  ['/api/identity/me', '账号会话'], ['/api/identity/csrf', '账号防伪'], ['/api/identity/connections', '本人连接'],
  ['/api/identity/connections/usage', '本人用量'], ['/api/connections/admin/connectors', '管理员连接器'],
  ['/api/connections/admin/grants', '管理员成员列表'], ['/api/connections/admin/usage', '工作空间用量'],
  ['/api/identity/connections/work-orders/begin', '开始授权'], ['/api/identity/connections/work-orders:disconnect', '断开'],
  ['/api/connections/admin/connectors/work-orders', '切换开关'], ['/connect/grant/callback/work-orders', '连接器回调'],
  ['/authorize', '假授权页'], ['/api/connections/work-orders/mcp', '代发'],
])
async function observe(response) {
  const path = new URL(response.url()).pathname
  if (path === '/api/connections/admin/connectors' && response.status() === 200) {
    try {
      const { items } = await response.json()
      if (Array.isArray(items)) {
        const fixture = items.find(item => item?.connector?.id === connector.id)
        adminList = fixture ? (fixture.connector.display_name === connector.name ? '已登记目标' : '登记名不符') : items.length ? '缺目标' : '空登记表'
      }
    } catch {}
  }
  if (response.status() < 400) return
  const label = routes.get(path) ?? (path.startsWith('/api/identity/connection-flows/') ? '流程结果' : undefined)
  if (label) httpFailures.add(label + ' ' + response.status())
}

function verify(value, message) { if (!value) throw new Error(message) }
async function success(response, label) {
  if (response.status() < 200 || response.status() >= 300) throw new Error(label + ' HTTP ' + response.status())
  return response
}
async function form(context, path, body) {
  const csrf = await (await success(await context.request.get(identity + '/api/identity/csrf', { maxRedirects: 0 }), '取身份服务防伪头')).json()
  return success(await context.request.post(identity + path, { headers: { [csrf.header]: csrf.token }, data: body, maxRedirects: 0 }), '提交账号表单')
}
async function login(context, person, tenantId = fixture.tenantId) {
  let result = await (await form(context, '/api/identity/login', { client_id: fixture.clientId, identifier: person.username,
    password: person.initialPassword ?? person.password, tenant_id: tenantId })).json()
  if (result.status === 'password_change_required') result = await (await form(context, '/api/identity/login/password', { ticket: result.ticket, new_password: person.password })).json()
  if (result.status === 'selection_required') {
    const choice = result.choices.find(item => item.tenant_id === tenantId)
    verify(choice, '没有测试工作空间')
    result = await (await form(context, '/api/identity/login/select', { ticket: result.ticket, membership_id: choice.membership_id })).json()
  }
  verify(result.status === 'authenticated' && result.tenant_id === tenantId, '未建立本机指定工作空间的账号会话')
}
async function addMember(context) {
  const csrf = await (await success(await context.request.get(gateway + '/auth/csrf', { maxRedirects: 0 }), '取网关防伪头')).json()
  const idempotencyKey = randomUUID()
  await success(await context.request.post(gateway + '/api/capabilities/qian.identity.server/directory.member.add/invoke', {
    headers: { [csrf.headerName]: csrf.token, 'Idempotency-Key': idempotencyKey },
    data: { idempotencyKey, identifier: member.username, displayName: member.displayName, initialPassword: member.initialPassword }, maxRedirects: 0 }), '建立第二位假成员')
}
async function connect(page, subject, allow) {
  await named(page, '连接').click()
  await page.waitForURL(url => url.origin === oauth && url.pathname === '/authorize')
  await page.locator('input[type="radio"][value="' + subject + '"]').check()
  await command(page, allow ? '允许' : '拒绝').click()
  await page.waitForURL(url => url.origin === identity && url.pathname === accountPath)
  await expect(page.getByText(allow ? '连接成功。' : /对方拒绝或取消了授权/)).toBeVisible()
}
async function usage(page, label, count) {
  const row = page.getByRole('table', { name: label }).getByRole('row').filter({ has: page.getByRole('rowheader', { name: connector.name }) })
  await expect(row.getByRole('cell')).toHaveText([String(count), '0', '0'])
}

// 复用桌面客户端的正规授权码、PKCE 和本机回调；只请求本次用的访问令牌。由 Kun 代发实际的 ping 产生可核对的差异计数。
async function driveUsage(context, count, expectedSubject) {
  const clientId = fixture.clientId, metadata = await oidc.discover({ issuer: identity + '/', fetch })
  const receiver = await loopback.startLoopback({ ports: [], path: '/callback', pageText: messages.callbackPageText('连接器验收') })
  const state = pkce.randomToken(), nonce = pkce.randomToken(), keys = pkce.createPkce()
  const controller = new AbortController()
  const pending = receiver.waitForCallback({ state, timeoutMs: 20000, signal: controller.signal }).then(async callback => {
    try {
      const code = oidc.readCallback(callback.params, metadata)
      const tokens = await oidc.exchangeCode({ metadata, clientId, code, redirectUri: receiver.redirectUri, verifier: keys.verifier, fetch, signal: controller.signal })
      oidc.readIdToken(tokens.idToken, { issuer: metadata.issuer, clientId, nonce, now: Date.now() })
      callback.respond('done')
      return tokens.accessToken
    } catch (error) { callback.respond('failed'); throw error }
  })
  pending.catch(() => {})
  try {
    // 用相应成员的真实身份会话确认授权。浏览器 Cookie 只在身份域使用；
    // 收到平台实际签发的重定向后，以没有 Cookie 的客户端交给本机接收器。
    const ask = oidc.buildAuthorizeUrl({ metadata, clientId, redirectUri: receiver.redirectUri, scopes: ['openid', 'qian.api'], state, nonce, challenge: keys.challenge })
    const requested = await context.request.get(ask, { maxRedirects: 0 })
    const consent = new URL(requested.headers().location ?? '', identity)
    verify(requested.status() === 302 && consent.origin === identity && consent.pathname === '/login/consent', '没有进入身份服务的确认页')
    const flow = consent.searchParams.get('flow'), resume = new URL(consent.searchParams.get('return_url') ?? '', identity)
    verify(flow && resume.origin === identity && resume.pathname === '/connect/authorize', '身份服务返回的确认流程不符')
    const review = await (await success(await context.request.get(identity + '/connect/consent?flow=' + encodeURIComponent(flow), { maxRedirects: 0 }), '读取授权确认')).json()
    verify(review.client?.id === clientId, '确认页不是本机测试客户端')
    await form(context, '/connect/consent', { flow, decision: 'allow' })
    const approved = await context.request.get(resume.href, { maxRedirects: 0 })
    const back = new URL(approved.headers().location ?? '', identity), receiverUrl = new URL(receiver.redirectUri)
    verify(approved.status() === 302 && !back.username && !back.password && !back.hash && back.origin === receiverUrl.origin && back.pathname === receiverUrl.pathname, '未回到本次桌面本机接收器')
    const finish = fetch(back, { credentials: 'omit', redirect: 'error', signal: controller.signal }).then(async reply => {
      await reply.body?.cancel()
      verify(reply.ok, '本机接收器未完成回调')
    })
    const [access] = await Promise.all([pending, finish])
    for (let i = 0; i < count; i++) {
      const request = i === 0 ? { method: 'tools/call', params: { name: 'whoami', arguments: {} } } : { method: 'ping' }
      const reply = await success(await context.request.post(gateway + '/api/connections/' + connector.id + '/mcp', { maxRedirects: 0,
        headers: { Authorization: 'Bearer ' + access, Accept: 'application/json, text/event-stream' },
        data: { jsonrpc: '2.0', id: i + 1, ...request } }), '通过 Kun 代发 MCP')
      const { result } = await reply.json()
      verify(result !== undefined, '假连接器未答复 MCP')
      if (i === 0) verify(result.structuredContent?.user === expectedSubject, '代发使用的假授权主体不符')
    }
  } finally { controller.abort(); await receiver.close() }
}

try {
  const health = await fetch(oauth + '/healthz', { redirect: 'error' }).then(response => response.json())
  verify(health.service === 'jiangxin-mock-oauth', '只允许仓库里的本机假授权服务器')
  browser = await chromium.launch()
  const options = { ignoreHTTPSErrors: true, locale: 'zh-CN', serviceWorkers: 'block' }
  const first = await browser.newContext(options), second = await browser.newContext(options)
  const other = managementOnly ? undefined : await browser.newContext(options)
  for (const context of browser.contexts()) {
    context.on('response', observe)
    context.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === oauth && target.pathname === '/authorize') oauthRequests.push(request.headerValue('cookie').then(value => value === null))
    })
    await context.route('**/*', route => browserOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort())
  }
  const management = await first.newPage(), owner = await first.newPage(), colleague = await second.newPage()
  stage = '管理员登录'
  await login(first, account)
  stage = '网关登录和管理员查看默认开关'
  await goAdmin(management)
  await expect(named(management, '启用')).toBeVisible({ timeout: 20000 })
  stage = '建立并登录第二个假成员'
  await addMember(first)
  stage = '第二个假成员首登并改密'
  await login(second, member)
  stage = '成员确认工作空间默认关闭连接器'
  await goAccount(colleague)
  await expect(colleague.getByText('这个工作空间尚未开放连接器。')).toBeVisible()
  stage = '管理员启用连接器'
  await named(management, '启用').click()
  await expect(named(management, '停用')).toBeVisible()
  stage = '第一名成员拒绝假授权'
  await goAccount(owner); await goAccount(colleague)
  await connect(owner, 'alice', false)
  stage = '第一名成员允许假授权'
  await connect(owner, 'alice', true)
  await expect(named(colleague, '连接')).toBeVisible()
  stage = '第二名成员允许假授权'
  await connect(colleague, 'bob', true)
  let otherOwner, otherAdmin
  if (other) {
    stage = '同一人进入第二个工作空间并确认默认关闭且没有用量'
    await login(other, account, fixture.otherTenantId)
    otherOwner = await other.newPage(); otherAdmin = await other.newPage()
    await goAccount(otherOwner); await goAdmin(otherAdmin)
    await expect(otherOwner.getByText('这个工作空间尚未开放连接器。')).toBeVisible()
    await expect(otherOwner.getByText('这段时间没有调用记录。')).toBeVisible()
    await expect(otherAdmin.getByText('当前没有成员连接。')).toBeVisible()
    await expect(otherAdmin.getByText('这段时间没有调用记录。')).toBeVisible()
    await named(otherAdmin, '启用').click()
    await expect(named(otherAdmin, '停用')).toBeVisible()
    await goAccount(otherOwner); await connect(otherOwner, 'bob', true)
    stage = '两租户分别代发并核对上游授权主体、每位成员和管理员的用量'
    await driveUsage(other, 4, 'bob')
    await driveUsage(first, 1, 'alice'); await driveUsage(second, 2, 'bob')
    await goAccount(owner); await goAccount(colleague); await goAdmin(management)
    await usage(owner, '我的用量', 1); await usage(colleague, '我的用量', 2)
    await usage(management, '按连接器合计的用量', 3)
    await goAccount(otherOwner); await goAdmin(otherAdmin)
    await usage(otherOwner, '我的用量', 4); await usage(otherAdmin, '按连接器合计的用量', 4)
    await expect(otherAdmin.getByRole('table', { name: '成员连接' }).getByRole('row')).toHaveCount(2)
  } else await goAdmin(management)
  const cookieFree = await Promise.all(oauthRequests)
  verify(cookieFree.length >= (other ? 8 : 6) && cookieFree.every(Boolean), '假授权请求未全部通过 Cookie 隔离检查')
  const grants = management.getByRole('table', { name: '成员连接' })
  await expect(grants.getByRole('columnheader')).toHaveText(['成员', '连接器', '状态', '连接时间', '操作'])
  await expect(grants.getByRole('row')).toHaveCount(3)
  const connectorRow = management.getByRole('row').filter({ has: named(management, '停用') })
  await expect(connectorRow.getByRole('cell').nth(2)).toHaveText('2')
  stage = '管理员收回第二名成员，第一名成员自行断开'
  await command(management, '收回 · ' + member.displayName + ' · ' + connector.name).click()
  await command(management, '确认收回').click()
  await expect(grants.getByRole('row')).toHaveCount(2)
  await goAccount(colleague); await expect(named(colleague, '连接')).toBeVisible()
  await goAccount(owner); await named(owner, '断开').click(); await command(owner, '确认断开').click()
  await expect(named(owner, '连接')).toBeVisible()
  await goAdmin(management); await expect(management.getByText('当前没有成员连接。')).toBeVisible()
  await named(management, '停用').click(); await command(management, '确认停用').click()
  await expect(named(management, '启用')).toBeVisible()
  if (otherAdmin && otherOwner) {
    stage = '第一租户停用后，第二租户的连接和用量仍属于自己'
    await goAccount(otherOwner); await goAdmin(otherAdmin)
    await expect(named(otherOwner, '断开')).toBeVisible()
    await expect(named(otherAdmin, '停用')).toBeVisible()
    await usage(otherOwner, '我的用量', 4); await usage(otherAdmin, '按连接器合计的用量', 4)
  }
  console.log(managementOnly
    ? '通过：两个真实 Kun 浏览器会话，已核验假授权允许、拒绝、两名成员连接、管理员收回、成员断开与停用。'
    : '通过：两个真实 Kun 工作空间与三个独立浏览器会话。甲成员分别 1 和 2 次、合计 3 次；同一人到乙授权给另一个假主体，乙个人及合计均为 4 次，甲停用后乙仍连着。')
} catch (error) {
  // Playwright 异常可能附带回调查询串或请求头，只输出固定阶段和 HTTP 状态。
  const http = /HTTP (\d{3})$/.exec(error?.message ?? '')
  const visible = browser ? await Promise.all(browser.contexts().flatMap(context => context.pages().map(where))) : []
  console.error('真实 Kun 页面验收失败：' + stage + (http ? '，HTTP ' + http[1] : '') + (httpFailures.size ? '，请求状态 ' + [...httpFailures].join('、') : '') +
    (adminList ? '，管理员列表 ' + adminList : '') + (visible.some(Boolean) ? '，页面 ' + visible.filter(Boolean).join(' / ') : ''))
  process.exitCode = 1
} finally { await browser?.close() }
