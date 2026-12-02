// 在一次性的本机 Kun 环境里验收两个产品入口。浏览器之间不共享 Cookie，不录网络轨迹或截图。
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import oidc from '../../desktop/src/account/oidc.js'
import pkce from '../../desktop/src/account/pkce.js'
import loopback from '../../desktop/src/account/loopback.js'
import messages from '../../desktop/src/account/messages.js'

const connector = { id: 'work-orders', name: '工单服务' }
const accountPath = '/login/account/connections'
const adminPath = '/admin/?section=connectors'
const state = process.env.JX_CONNECTIONS_E2E_STATE
if (!state) throw new Error('需要由本机连接器验收入口提供专用环境。')
const readState = async name => JSON.parse(await readFile(join(state, name), 'utf8'))
const endpoints = await readState('endpoints.json')
function localOrigin(input, protocol) {
  const url = new URL(input)
  if (url.protocol !== protocol || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password) throw new Error('验收只使用本机测试服务')
  return url.origin
}
const identity = localOrigin(endpoints.issuer, 'http:')
const gateway = localOrigin(endpoints.gatewayTls, 'https:')
const oauth = localOrigin(process.env.JX_CONNECTIONS_E2E_OAUTH, 'http:')
const browserOrigins = new Set([identity, gateway, oauth])
const account = (await readState('accounts.json')).demoAdmin
const progress = await readState('seed.json')
const password = () => 'Jx7-' + randomBytes(16).toString('hex')
const member = { username: 'u' + randomBytes(6).toString('hex'), displayName: '连接验收成员', initialPassword: password(), password: password() }
const goAccount = page => page.goto(identity + accountPath)
const goAdmin = page => page.goto(gateway + adminPath)
const command = (page, label) => page.getByRole('button', { name: label, exact: true })
const named = (page, label) => command(page, label + ' · ' + connector.name)
let stage = '启动本机浏览器'
let browser

function verify(value, message) { if (!value) throw new Error(message) }
async function success(response, label) {
  if (response.status() < 200 || response.status() >= 300) throw new Error(label + ' HTTP ' + response.status())
  return response
}
async function form(context, path, body) {
  const csrf = await (await success(await context.request.get(identity + '/api/identity/csrf', { maxRedirects: 0 }), '取身份服务防伪头')).json()
  return success(await context.request.post(identity + path, { headers: { [csrf.header]: csrf.token }, data: body, maxRedirects: 0 }), '提交账号表单')
}
async function login(context, person) {
  let result = await (await form(context, '/api/identity/login', { client_id: endpoints.clients.seed, identifier: person.username,
    password: person.initialPassword ?? person.password, tenant_id: progress.tenantId })).json()
  if (result.status === 'password_change_required') result = await (await form(context, '/api/identity/login/password', { ticket: result.ticket, new_password: person.password })).json()
  if (result.status === 'selection_required') {
    const choice = result.choices.find(item => item.tenant_id === progress.tenantId)
    verify(choice, '没有测试工作空间')
    result = await (await form(context, '/api/identity/login/select', { ticket: result.ticket, membership_id: choice.membership_id })).json()
  }
  verify(result.status === 'authenticated', '未建立本机账号会话')
}
async function addMember(context) {
  const csrf = await (await success(await context.request.get(gateway + '/auth/csrf', { maxRedirects: 0 }), '取网关防伪头')).json()
  await success(await context.request.post(gateway + '/api/directory/members', { headers: { [csrf.headerName]: csrf.token, 'Idempotency-Key': randomUUID() },
    data: { identifier: member.username, display_name: member.displayName, initial_password: member.initialPassword }, maxRedirects: 0 }), '建立第二位假成员')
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
async function driveUsage(context, count) {
  const clientId = endpoints.clients.seed, metadata = await oidc.discover({ issuer: identity + '/', fetch })
  const receiver = await loopback.startLoopback({ ports: [], path: '/callback', pageText: messages.callbackPageText('连接器验收') })
  const callbackOrigin = new URL(receiver.redirectUri).origin
  browserOrigins.add(callbackOrigin)
  const state = pkce.randomToken(), nonce = pkce.randomToken(), keys = pkce.createPkce()
  const controller = new AbortController(), page = await context.newPage()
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
    await page.goto(oidc.buildAuthorizeUrl({ metadata, clientId, redirectUri: receiver.redirectUri, scopes: ['openid', 'qian.api'], state, nonce, challenge: keys.challenge }))
    await command(page, '允许').click()
    const access = await pending
    for (let i = 0; i < count; i++) {
      const reply = await success(await context.request.post(gateway + '/api/connections/' + connector.id + '/mcp', { maxRedirects: 0,
        headers: { Authorization: 'Bearer ' + access, Accept: 'application/json, text/event-stream' },
        data: { jsonrpc: '2.0', id: i + 1, method: 'ping' } }), '通过 Kun 代发 ping')
      verify((await reply.json()).result !== undefined, '假连接器未答复 ping')
    }
  } finally { controller.abort(); await receiver.close(); await page.close(); browserOrigins.delete(callbackOrigin) }
}

try {
  const fixture = await fetch(oauth + '/healthz', { redirect: 'error' }).then(response => response.json())
  verify(fixture.service === 'jiangxin-mock-oauth', '只允许仓库里的本机假授权服务器')
  browser = await chromium.launch()
  const options = { ignoreHTTPSErrors: true, locale: 'zh-CN', serviceWorkers: 'block' }
  const first = await browser.newContext(options), second = await browser.newContext(options)
  for (const context of [first, second]) await context.route('**/*', route =>
    browserOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort())
  const management = await first.newPage(), owner = await first.newPage(), colleague = await second.newPage()
  stage = '管理员登录、登记假成员并启用连接器'
  await login(first, account)
  await goAdmin(management)
  await expect(named(management, '启用')).toBeVisible({ timeout: 20000 })
  await addMember(first)
  await login(second, member)
  await goAccount(colleague)
  await expect(colleague.getByText('这个工作空间尚未开放连接器。')).toBeVisible()
  await named(management, '启用').click()
  await expect(named(management, '停用')).toBeVisible()
  stage = '拒绝授权、两名成员分别连接'
  await goAccount(owner); await goAccount(colleague)
  await connect(owner, 'alice', false)
  await connect(owner, 'alice', true)
  await expect(named(colleague, '连接')).toBeVisible()
  await connect(colleague, 'bob', true)
  stage = '两名成员代发一次和两次，核对本人及租户的结果'
  await driveUsage(first, 1); await driveUsage(second, 2)
  await goAccount(owner); await goAccount(colleague); await goAdmin(management)
  await usage(owner, '我的用量', 1); await usage(colleague, '我的用量', 2)
  await usage(management, '按连接器合计的用量', 3)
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
  console.log('通过：两个真实 Kun 浏览器会话；假授权允许、拒绝；成员计数 1 和 2，租户合计 3；收回、断开与停用。')
} catch (error) {
  // Playwright 异常可能附带回调查询串或请求头，只输出固定阶段和 HTTP 状态。
  const http = /HTTP (\d{3})$/.exec(error?.message ?? '')
  console.error('真实 Kun 页面验收失败：' + stage + (http ? '，HTTP ' + http[1] : ''))
  process.exitCode = 1
} finally { await browser?.close() }
