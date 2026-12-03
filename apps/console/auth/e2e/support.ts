import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { fillSecret } from './secret.ts'

/**
 * 浏览器流程的共用件：地址、种子账号、CSP 违规收集、axe 扫描、请求与泄露检查、运营接口。
 * 种子账号和上游 Dex 的用户在运行时从 Kun 的检出里读，口令只在内存里；临时口令现场生成，同样不打印、不落盘。
 * 填口令一律经 fillSecret（secret.ts）：填失败时报错里的口令换成 ***。
 */

export const identity = (process.env.JX_AUTH_E2E_IDENTITY ?? 'http://127.0.0.1:5090').replace(/\/$/, '')
export const rp = (process.env.JX_AUTH_E2E_RP ?? 'https://localhost:5443').replace(/\/$/, '')
const kunRoot = process.env.JX_AUTH_E2E_KUN_ROOT
if (!kunRoot) throw new Error('先把 JX_AUTH_E2E_KUN_ROOT 设成 Kun 的检出目录：种子账号在运行时从那里读')

interface SeedPerson { key: string; displayName: string; username: string; password: string }
interface Seed { persons: SeedPerson[]; tenants: { code: string; name: string }[] }
const seed = JSON.parse(readFileSync(resolve(kunRoot, 'tools/Kun.Dev.Shell/seed/accounts.json'), 'utf8')) as Seed

export function person(key: string): SeedPerson {
  const found = seed.persons.find(item => item.key === key)
  if (!found) throw new Error(`种子里没有 ${key}`)
  return found
}

export function tenant(code: string): { code: string; name: string } {
  const found = seed.tenants.find(item => item.code === code)
  if (!found) throw new Error(`种子里没有租户 ${code}`)
  return found
}

/** 上游 Dex 本地密码库里的用户（Kun 的联调环境用同一个文件渲染 Dex 配置）。 */
export const dexUser = JSON.parse(readFileSync(resolve(kunRoot, 'tools/Kun.Dev.Shell/seed/dex.json'), 'utf8')) as { email: string; password: string }

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const loginPage = new RegExp(`^${escape(identity)}/login\\?ReturnUrl=`)
export const selectPage = new RegExp(`^${escape(identity)}/login/select-tenant\\?return_url=`)
export const connectorLanding = new RegExp(`^${escape(identity)}/login/connector/dex\\?flow=[0-9a-f-]{36}$`)
export const home = `${rp}/`

/**
 * 令牌样的串：JWT（JWS / JWE）的头段以 eyJ 起头；令牌参数名。和 Kun 外壳验收用的是同一条检测式，防伪令牌那种没有点号的随机串不算。
 */
export const tokenLike = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{2,}|access_token|refresh_token|id_token|selection_token/

/** 临时口令：只在内存里。 */
export const temporaryPassword = () => `Jx-${randomBytes(15).toString('base64url')}`
/** 临时账号的用户名：字母开头，不像手机号也不像邮箱。 */
export const temporaryUsername = (prefix: string) => `${prefix}${randomBytes(5).toString('hex')}`

/** 每个文档都收集 securitypolicyviolation，用例结束时必须为零。 */
export function collectCspViolations(): void {
  const violations: string[] = []
  test.beforeEach(async ({ page }) => {
    violations.length = 0
    await page.exposeFunction('jxCspViolation', (detail: string) => {
      violations.push(detail)
    })
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => {
        ;(window as unknown as { jxCspViolation(detail: string): void }).jxCspViolation(`${location.origin} ${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber}`)
      })
    })
  })
  test.afterEach(() => {
    expect(violations, 'CSP 违规').toEqual([])
  })
}

/** 认证页上 axe 零 serious、零 critical。等两帧，让焦点和过渡落定。 */
export async function accessible(page: Page, step: string): Promise<void> {
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  const results = await new AxeBuilder({ page }).analyze()
  const blocking = results.violations.filter(violation => violation.impact === 'critical' || violation.impact === 'serious')
  expect(blocking.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join('; ')}`), `${step}：axe`).toEqual([])
}

/**
 * 用 Tab 走一遍页面上的可聚焦控件，每一个都要有看得见的焦点框：2px 实线、颜色是焦点色。
 * 选择工作空间的卡片按钮自己不画框，框画在卡片（li）上。等过渡结束再读样式。焦点走出页面（落到浏览器）再回来接着走，
 * 走回已经走过的控件或走满 limit 步为止。
 */
export async function expectVisibleFocus(page: Page, step: string, limit = 24): Promise<string[]> {
  const visited: string[] = []
  for (let index = 0; index < limit; index++) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(250)
    const ring = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null
      if (!element || element === document.body) return null
      const own = getComputedStyle(element)
      const holder = own.outlineStyle === 'none' && element.closest('li') ? element.closest('li')! : element
      const style = getComputedStyle(holder)
      const focus = getComputedStyle(document.body).getPropertyValue('--dsw-alias-state-business-primary').trim()
      const probe = document.createElement('span')
      probe.style.color = focus
      document.body.append(probe)
      const focusColor = getComputedStyle(probe).color
      probe.remove()
      const label = element instanceof HTMLInputElement ? element.labels?.[0]?.textContent : null
      const name = element.getAttribute('aria-label') ?? label ?? element.textContent?.trim().slice(0, 20) ?? element.tagName
      return { name: `${element.tagName.toLowerCase()} ${name}`, style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor, focusColor, inPanel: !!element.closest('header') }
    })
    if (!ring) continue
    if (visited.includes(ring.name)) break
    visited.push(ring.name)
    expect(ring.style, `${step}：${ring.name} 的焦点框`).toBe('solid')
    expect(ring.width, `${step}：${ring.name} 的焦点框宽度`).toBe('2px')
    // 品牌栏里的焦点色换成了深底上的浅色（--jx-color-panel-focus），只核对主区域的颜色。
    if (!ring.inPanel) expect(ring.color, `${step}：${ring.name} 的焦点框颜色`).toBe(ring.focusColor)
  }
  expect(visited.length, `${step}：可聚焦的控件`).toBeGreaterThan(0)
  return visited
}

/** 账号密码表单（登录页和单点登录落点的验证共用）。 */
export async function fillLogin(scope: Page | ReturnType<Page['getByTestId']>, account: { username: string; password: string }): Promise<void> {
  const agreement = scope.getByRole('checkbox')
  if (await agreement.count()) await agreement.check()
  await scope.getByLabel('用户名、手机号或邮箱').fill(account.username)
  await fillSecret(scope.getByLabel('密码', { exact: true }), account.password)
  await expect(scope.getByLabel('密码', { exact: true })).toHaveAttribute('type', 'password')
  await scope.getByRole('button', { name: '登录', exact: true }).click()
}

/** 外壳的「会话信息」页：经账号菜单进入。 */
export async function openSession(page: Page): Promise<void> {
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '会话信息' }).click()
  await expect(page.getByRole('heading', { name: '会话信息', exact: true })).toBeVisible()
}

/** 页面对身份服务发出的请求与收到的响应。 */
export interface Observed {
  /** 发往 /api/identity/* 的请求，按发出的顺序。 */
  calls: { method: string; path: string; body: Record<string, unknown> | null }[]
  /** 主框架和子资源请求过的全部地址。 */
  urls: string[]
  /** 只记录 JSON 响应的检查结果，失败时不会打印包含防伪凭据的响应体。 */
  responseContainsToken: boolean
  connectionContexts: Set<string>
  /** 身份服务发过的登录票据（只用来证明它们没有进存储和地址）。 */
  tickets: Set<string>
}

export function observe(page: Page): Observed {
  const observed: Observed = { calls: [], urls: [], responseContainsToken: false, connectionContexts: new Set(), tickets: new Set() }
  page.on('request', request => {
    observed.urls.push(request.url())
    const url = new URL(request.url())
    if (url.origin !== identity || !url.pathname.startsWith('/api/identity/')) return
    let body: Record<string, unknown> | null = null
    if (request.method() === 'POST') {
      try {
        body = request.postDataJSON() as Record<string, unknown>
      } catch {
        body = { unreadable: true }
      }
    }
    observed.calls.push({ method: request.method(), path: url.pathname, body })
    expect(request.headers().authorization, url.pathname).toBeUndefined()
  })
  page.on('response', async response => {
    const url = new URL(response.url())
    if (url.origin !== identity && url.origin !== rp) return
    if (!(response.headers()['content-type'] ?? '').includes('json')) return
    try {
      const text = await response.text()
      observed.responseContainsToken ||= tokenLike.test(text)
      const data = JSON.parse(text) as { ticket?: unknown; connection_context?: unknown }
      if (['/api/identity/csrf', '/auth/csrf'].includes(url.pathname) && typeof data.connection_context === 'string' && data.connection_context)
        observed.connectionContexts.add(data.connection_context)
      if (typeof data.ticket === 'string') observed.tickets.add(data.ticket)
    } catch {
      // 跳转或已取消的响应没有可读的体。
    }
  })
  return observed
}

/** 请求体的字段：只有接口规定的那几个。 */
const BODY_FIELDS: [RegExp, string[]][] = [
  [/^\/api\/identity\/login$/, ['client_id', 'identifier', 'password', 'tenant_id']],
  [/^\/api\/identity\/login\/select$/, ['membership_id', 'ticket']],
  [/^\/api\/identity\/login\/password$/, ['new_password', 'ticket']],
  [/^\/api\/identity\/session\/switch$/, []],
  [/^\/api\/identity\/connectors\/[^/]+\/begin$/, ['client_id', 'return_url', 'tenant']],
  [/^\/api\/identity\/connector-flows\/[^/]+\/signin$/, ['identifier', 'password']],
  [/^\/api\/identity\/connector-flows\/[^/]+\/bind$/, ['mode']],
]

/** 每个 POST 前都新取了一次防伪令牌；请求体只有规定的字段。 */
export function expectWellFormedCalls(observed: Observed): void {
  let csrfSincePost = false
  let posts = 0
  for (const call of observed.calls) {
    if (call.method === 'GET' && call.path === '/api/identity/csrf') csrfSincePost = true
    if (call.method !== 'POST') continue
    posts += 1
    expect(csrfSincePost, `${call.path} 之前没有新取防伪令牌`).toBe(true)
    csrfSincePost = false
    const rule = BODY_FIELDS.find(([pattern]) => pattern.test(call.path))
    expect(rule, `没有登记的 POST ${call.path}`).toBeTruthy()
    expect(Object.keys(call.body ?? {}).sort(), call.path).toEqual(rule![1])
  }
  expect(posts, '至少发过一个 POST').toBeGreaterThan(0)
}

/** 存储、Cookie、地址、响应体里没有令牌样的串；登录票据没有进存储和任何地址。 */
export async function noLeak(page: Page, step: string, observed: Observed): Promise<void> {
  const exposed = await page.evaluate(() => ({
    url: location.href,
    cookie: document.cookie,
    local: JSON.stringify({ ...localStorage }),
    session: JSON.stringify({ ...sessionStorage }),
  }))
  const text = JSON.stringify(exposed)
  expect(tokenLike.test(text), `${step}：存储、Cookie 与地址出现令牌`).toBe(false)
  for (const ticket of observed.tickets) {
    expect(text.includes(ticket), `${step}：登录票据进了存储或地址`).toBe(false)
    expect(observed.urls.some(url => url.includes(ticket) || url.includes(encodeURIComponent(ticket))), `${step}：登录票据进了请求地址`).toBe(false)
  }
  for (const context of observed.connectionContexts) {
    expect(text.includes(context), `${step}：连接上下文进了存储或地址`).toBe(false)
    expect(observed.urls.some(url => url.includes(context) || url.includes(encodeURIComponent(context))), `${step}：连接上下文进了请求地址`).toBe(false)
  }
  expect(observed.responseContainsToken, `${step}：响应体出现令牌`).toBe(false)
  // 认证页在身份服务的源上只记住语言这一项。
  if (new URL(exposed.url).origin === identity) {
    expect(Object.keys(JSON.parse(exposed.local) as object).filter(key => key !== 'jx.auth.locale'), `${step}：本机存储`).toEqual([])
    expect(exposed.session, `${step}：会话存储`).toBe('{}')
  }
}

/** 平台运营（种子里的 operator，持平台超管）经网关调运营接口：新建临时账号、重置租户管理员的密码。登录也走认证页。 */
export async function operatorApi(browser: Browser) {
  const context = await browser.newContext({ baseURL: rp, ignoreHTTPSErrors: true, locale: 'zh-CN' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page).toHaveURL(loginPage)
  await fillLogin(page, person('operator'))
  await expect(page).toHaveURL(home)

  async function send(method: 'GET' | 'POST', path: string, data?: unknown) {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (method === 'POST') {
      const csrf = await context.request.get('/auth/csrf', { headers: { Accept: 'application/json' } })
      expect(csrf.status(), '网关防伪令牌').toBe(200)
      const { headerName, token } = (await csrf.json()) as { headerName: string; token: string }
      headers[headerName] = token
    }
    return method === 'GET' ? context.request.get(path, { headers }) : context.request.post(path, { headers, data })
  }

  return {
    /** 新建一个自然人（不属于任何企业），初始密码下次登录必须改。 */
    async createAccount(account: { username: string; password: string }): Promise<void> {
      const response = await send('POST', '/api/tenancy/admin-accounts', { displayName: '认证页验收临时账号', identifierKind: 'username', identifier: account.username, initialPassword: account.password })
      expect(response.status(), '新建临时账号').toBe(201)
    },
    /** 把某个租户当前管理员的密码重置成临时密码：下次登录强制改密。 */
    async resetAdminPassword(code: string, password: string): Promise<void> {
      const list = await send('GET', '/api/tenancy/tenants?take=100')
      expect(list.status(), '租户列表').toBe(200)
      const target = ((await list.json()) as { items: { id: string; code: string }[] }).items.find(item => item.code === code)
      expect(target, `租户 ${code}`).toBeTruthy()
      const admins = await send('GET', `/api/tenancy/tenants/${target!.id}/admins`)
      expect(admins.status(), '租户管理员').toBe(200)
      const admin = ((await admins.json()) as { items: { membershipId: string }[] }).items[0]
      expect(admin, `租户 ${code} 的管理员`).toBeTruthy()
      const reset = await send('POST', `/api/tenancy/tenants/${target!.id}/admins/${admin!.membershipId}:reset-password`, { newPassword: password })
      expect(reset.status(), '重置管理员密码').toBe(204)
    },
    close: () => context.close(),
  }
}

/** 从外壳进登录页：外壳没有会话，顶层跳到身份服务的同源认证页。 */
export async function openLogin(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page).toHaveURL(loginPage)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

/** 单点登录：填企业域名并确认，到上游登录（上游记得会话时会直接回来）。 */
export async function startDex(page: Page, tenantCode: string): Promise<void> {
  await page.getByRole('button', { name: '企业 SSO' }).click()
  await page.getByLabel('企业域名', { exact: true }).fill(tenantCode)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: '前往企业登录页面' }).click()
  await page.waitForURL(url => url.pathname.startsWith('/dex/') || url.href.startsWith(`${identity}/login/connector/`))
  if (new URL(page.url()).pathname.startsWith('/dex/auth')) {
    await page.locator('input[name=login]').fill(dexUser.email)
    await fillSecret(page.locator('input[name=password]'), dexUser.password)
    await page.locator('#submit-login').click()
  }
}
