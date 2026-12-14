import { sampleWechatCode } from './wechat-bitmap.ts'
import { mkdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// 紧凑排版（授权请求带 display=popup，客户端登录窗口里的登录卡片）：运行真实构建产物，在浏览器的网络边界提供身份服务的替身，
// 不向外部地址投递。每个状态核对零 CSP 违规、axe 零 serious 与 critical、html 与 body 透明，再截一张图：
// 页面本身是透明的，截图时垫一层浅色底，方便和设计稿对照。截图写到 JX_AUTH_E2E_SHOTS（缺省 test-results/compact）。

const origin = 'https://identity.example.test'
const authorize = '/connect/authorize?client_id=jx-desktop&response_type=code&display=popup&state=sample'
const entry = origin + '/login?ReturnUrl=' + encodeURIComponent(authorize)
const shots = resolve(process.env.JX_AUTH_E2E_SHOTS ?? 'test-results/compact')
// 客户端形态下缺省打开的方式（身份服务合入登录方式配置以后的缺省：不含账号密码）。
const CLIENT_METHODS = ['wechat', 'sms', 'email', 'sso']

interface Setup {
  methods?: string[]
  flags?: Partial<Record<'email' | 'wechat' | 'sms' | 'sso' | 'password', boolean>>
  sso?: Record<string, unknown>
  terms?: Record<string, unknown>
  wechat?: 'pending' | 'scanned'
  lastMethod?: string
}

const TERMS = { service_url: 'https://legal.example.test/terms', privacy_url: 'https://legal.example.test/privacy' }

async function serve(page: Page, setup: Setup = {}) {
  const csp: string[] = []
  const writes: string[] = []
  const methods = setup.methods ?? CLIENT_METHODS
  const code = await sampleWechatCode(page)
  await page.exposeFunction('recordCsp', (detail: string) => csp.push(detail))
  await page.addInitScript((lastMethod) => {
    document.addEventListener('securitypolicyviolation', (event) => {
      void (window as unknown as { recordCsp(s: string): void }).recordCsp(event.violatedDirective)
    })
    if (lastMethod) window.localStorage.setItem('jx.auth.method', lastMethod)
  }, setup.lastMethod ?? null)
  await page.route(origin + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    if (path === '/login' || path === '/login/consent' || path === '/login/select-tenant') return route.fulfill({ path: resolve('dist/auth/index.html'), contentType: 'text/html' })
    if (path.startsWith('/login/assets/')) return route.fulfill({ path: resolve('dist/auth/assets', basename(path)) })
    if (req.method() === 'POST') writes.push(path)
    switch (path) {
      case '/api/identity/login-methods':
        return route.fulfill({
          json: {
            registration: false, email: methods.includes('email'), sms: methods.includes('sms'), wechat: methods.includes('wechat'),
            surface: 'desktop', methods,
            sso: { default_domain: 'huachen', domain_suffix: '.jiangxin.example', search_enabled: true, ...setup.sso },
            terms: setup.terms ?? TERMS,
            ...setup.flags,
          },
        })
      case '/api/identity/csrf':
        return route.fulfill({ json: { header: 'X-Verification', token: 'sample' } })
      case '/api/identity/codes':
        return route.fulfill({ json: { challenge_id: 'sent-1', expires_in: 300, retry_after: 48 } })
      case '/api/identity/wechat/start':
        return route.fulfill({ json: { challenge_id: 'qr', expires_in: 120, qr_image: code } })
      case '/api/identity/wechat/status':
        return route.fulfill({ json: { status: setup.wechat === 'scanned' ? 'scanned' : 'pending' } })
      case '/api/identity/sso/enterprises':
        return route.fulfill({
          json: {
            items: [
              { name: '华辰精工科技有限公司', domain: 'huachen' },
              { name: '华辰智能装备有限公司', domain: 'hczb' },
            ],
          },
        })
      case '/api/identity/session/switch':
        return route.fulfill({
          json: {
            status: 'selection_required', ticket: 'select',
            choices: [
              { display_name: '测试成员', membership_id: 'member-a', tenant_id: 'org-a', tenant_code: 'huachen', tenant_name: '华辰精工' },
              { display_name: '测试成员', membership_id: 'member-b', tenant_id: 'org-b', tenant_code: 'hczb', tenant_name: '华辰智能装备' },
            ],
          },
        })
      case '/connect/consent':
        return route.fulfill({
          json: {
            client: { id: 'jx-desktop', name: '匠心客户端' },
            account: { display_name: '测试成员' },
            tenant: { id: 'org-a', name: '华辰精工' },
            platform: false,
            redirect: { host: '127.0.0.1:53124', loopback: true },
          },
        })
      default:
        return route.fulfill({ status: 404, body: '' })
    }
  })
  return { csp, writes }
}

/** 页面透明、零 serious 与 critical，然后截图：先截透明的原图，再垫一层浅色底合成一张。 */
async function check(page: Page, name: string, csp: string[]) {
  const background = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor])
  expect(background).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'])
  const result = await new AxeBuilder({ page }).analyze()
  const issues = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(issues.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([])
  expect(csp).toEqual([])
  mkdirSync(shots, { recursive: true })
  // 截图前扫描线按减少动效停在固定位置，再把鼠标挪开（换方式时鼠标停在上一页按钮的位置，会把这一页的图标显示成悬停）。
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.mouse.move(1, 1)
  await page.waitForTimeout(200)
  const raw = await page.screenshot({ omitBackground: true, fullPage: true })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const size = page.viewportSize() ?? { width: 472, height: 640 }
  const backdrop = await page.context().newPage()
  await backdrop.setViewportSize(size)
  await backdrop.setContent(`<!doctype html><html><body style="margin:0;min-height:100vh;background:
    radial-gradient(420px 300px at 90% 106%, rgba(47,212,200,.22), transparent 70%),
    radial-gradient(360px 260px at 4% -8%, rgba(22,100,255,.13), transparent 70%),
    linear-gradient(rgba(22,100,255,.05) 1px, transparent 1px) 0 0 / 36px 36px,
    linear-gradient(90deg, rgba(22,100,255,.05) 1px, transparent 1px) 0 0 / 36px 36px,
    linear-gradient(180deg, #fff 0%, #f7faff 58%, #edf6ff 100%)">
    <img alt="" style="display:block" src="data:image/png;base64,${raw.toString('base64')}"></body></html>`)
  await backdrop.screenshot({ path: join(shots, `${name}.png`), fullPage: true })
  await backdrop.close()
}

test.use({ viewport: { width: 472, height: 640 } })

function desktopLoginEntry(display: 'page' | null = 'page') {
  const params = new URLSearchParams({
    client_id: 'jx-desktop', response_type: 'code', redirect_uri: 'http://127.0.0.1:53124/callback',
    state: 'sample', nonce: 'sample', scope: 'openid', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', display: 'page',
  })
  if (display === null) params.delete('display')
  return origin + '/login?ReturnUrl=' + encodeURIComponent('/connect/authorize?' + params)
}

test('系统浏览器里的桌面登录卡片有工程网格和字符连线，可切换管理员开放的方式', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 720 })
  const { csp } = await serve(page, { methods: ['password', 'wechat'] })
  const [fieldResponse] = await Promise.all([
    page.waitForResponse(/\/login\/assets\/engineering-field-[\w-]+\.svg$/),
    page.goto(desktopLoginEntry()),
  ])
  expect(fieldResponse.ok()).toBe(true)
  const artwork = await fieldResponse.text()
  expect(artwork).toContain('WMS</text>')
  expect(artwork).toContain('<path ')
  const shell = page.locator('.jx-compact-shell[data-layout="desktop"]')
  const brand = shell.getByText('匠心工业智能体平台', { exact: true })
  await expect(brand).toBeVisible()
  await expect(shell.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  await expect(shell.getByRole('list', { name: '其他登录方式' }).getByRole('button')).toHaveText(['微信扫码'])
  const layers = await shell.evaluate(el => ({
    grid: getComputedStyle(el, '::before').backgroundImage,
    fade: getComputedStyle(el, '::before').maskImage,
    field: getComputedStyle(el, '::after').maskImage,
    opacity: Number(getComputedStyle(el, '::after').opacity),
  }))
  expect(layers.grid).toContain('linear-gradient')
  expect(layers.fade).toContain('radial-gradient')
  expect(layers.field).toMatch(/\/login\/assets\/engineering-field-[\w-]+\.svg/)
  expect(layers.opacity).toBeGreaterThan(0)
  await expect(page.locator('.jx-brand-panel, .jx-auth-header')).toHaveCount(0)
  mkdirSync(shots, { recursive: true })
  await page.screenshot({ path: join(shots, 'desktop-browser-password.png') })
  await shell.getByRole('button', { name: '微信扫码', exact: true }).click()
  await expect(shell.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeVisible()
  await expect(brand).toHaveCount(1)
  await page.screenshot({ path: join(shots, 'desktop-browser-wechat.png') })
  await shell.getByRole('button', { name: '账号密码', exact: true }).click()
  await expect(shell.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  expect(csp).toEqual([])
})

test('桌面首次打开时微信排第一，卡片下方显示其余开放的方式', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 720 })
  const { csp } = await serve(page)
  await page.goto(desktopLoginEntry())
  await expect(page.getByRole('heading', { name: '微信扫码登录' })).toBeVisible()
  await expect(page.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeVisible()
  await expect(page.getByRole('list', { name: '其他登录方式' }).getByRole('button')).toHaveText(['手机号', '邮箱', '企业 SSO'])
  await expect(page.getByRole('button', { name: '账号密码', exact: true })).toHaveCount(0)
  expect(csp).toEqual([])
  mkdirSync(shots, { recursive: true })
  await page.screenshot({ path: join(shots, 'desktop-default-wechat.png') })
})

test('目录只有密码时直接展示密码表单，不提供其他渠道或发送预请求', async ({ page }) => {
  const { writes, csp } = await serve(page, { methods: ['password'], lastMethod: 'wechat' })
  await page.goto(desktopLoginEntry())
  await expect(page.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  await expect(page.getByRole('list', { name: '其他登录方式' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(手机号|邮箱|企业 SSO|微信扫码)$/ })).toHaveCount(0)
  await expect(page.getByText('微信扫码暂不可用', { exact: true })).toHaveCount(0)
  expect(writes).toEqual([])
  expect(csp).toEqual([])
})

test('目录中列出但未就绪的短信、扫码和单点登录不能被历史偏好重新打开', async ({ page }) => {
  const { writes, csp } = await serve(page, {
    methods: ['wechat', 'sms', 'sso', 'password', 'email'], lastMethod: 'sms',
    flags: { sms: false, wechat: false, sso: false },
  })
  await page.goto(desktopLoginEntry())
  await expect(page.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  await expect(page.getByRole('list', { name: '其他登录方式' }).getByRole('button')).toHaveText(['邮箱'])
  await page.getByRole('button', { name: '邮箱', exact: true }).click()
  await expect(page.getByRole('list', { name: '其他登录方式' }).getByRole('button')).toHaveText(['账号密码'])
  await expect(page.getByRole('button', { name: /^(手机号|企业 SSO|微信扫码)$/ })).toHaveCount(0)
  expect(writes).toEqual([])
  expect(csp).toEqual([])
})

test('旧客户端省略 display 时仍显示浏览器引导，窄屏可完成表单并切换语言', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  const { csp } = await serve(page, { methods: ['password'] })
  await page.goto(desktopLoginEntry(null))
  const shell = page.locator('[data-layout="desktop"]')
  await expect(shell.getByText('登录匠心客户端', { exact: true })).toBeVisible()
  await expect(shell.getByText('在浏览器完成登录后，请返回匠心继续使用。', { exact: true })).toBeVisible()
  await expect(shell.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  await expect(shell.getByRole('list', { name: '其他登录方式' })).toHaveCount(0)
  await page.getByLabel('用户名、手机号或邮箱').fill('demo')
  await page.getByLabel('密码', { exact: true }).fill('sample-password')
  await page.getByRole('checkbox', { name: /我已阅读并同意/ }).check()
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(shell.getByText('Sign in to the Jiangxin desktop app', { exact: true })).toBeVisible()
  const result = await new AxeBuilder({ page }).analyze()
  expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  expect(csp).toEqual([])
})

test('扫码页：缺省方式、上次登录的标、协议一行', async ({ page }) => {
  const { csp } = await serve(page, { lastMethod: 'wechat' })
  await page.goto(entry)
  await expect(page.getByRole('heading', { name: '微信扫码登录' })).toBeVisible()
  const popup = page.locator('.jx-compact-shell[data-layout="popup"]')
  expect(await popup.evaluate(el => getComputedStyle(el, '::after').maskImage)).toBe('none')
  await expect(page.getByText('上次登录')).toBeVisible()
  await expect(page.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeVisible()
  await expect(page.locator('header, .jx-brand-panel, .jx-language')).toHaveCount(0)
  await check(page, '01-scan', csp)
})

test('扫码页放在客户端窗口大小里：卡片水平垂直居中', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 720 })
  const { csp } = await serve(page, { lastMethod: 'wechat' })
  await page.goto(entry)
  await expect(page.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeVisible()
  const card = await page.locator('main').boundingBox()
  expect(card && Math.round(card.width)).toBe(400)
  expect(card && Math.abs(card.x + card.width / 2 - 560)).toBeLessThanOrEqual(1)
  expect(card && Math.abs(card.y + card.height / 2 - 360)).toBeLessThanOrEqual(1)
  await check(page, '01-scan-window', csp)
})

test('扫码页：已扫，等手机上确认', async ({ page }) => {
  const { csp } = await serve(page, { wechat: 'scanned' })
  await page.goto(entry)
  await expect(page.getByText('扫码成功')).toBeVisible()
  await check(page, '02-scan-scanned', csp)
})

test('扫码页：二维码过期', async ({ page }) => {
  await page.clock.install()
  const { csp } = await serve(page)
  await page.goto(entry)
  await expect(page.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeVisible()
  await page.clock.fastForward(121_000)
  await expect(page.getByText('二维码已过期')).toBeVisible()
  await expect(page.getByText('为了安全，二维码 2 分钟内有效')).toBeVisible()
  await check(page, '03-scan-expired', csp)
})

test('手机号：发了验证码，倒计时中；勾上协议、填齐才能登录', async ({ page }) => {
  await page.clock.install()
  const { csp, writes } = await serve(page)
  await page.goto(entry)
  await page.getByRole('button', { name: '手机号' }).click()
  await expect(page.getByRole('heading', { name: '手机号登录' })).toBeFocused()
  await page.getByLabel('手机号').fill('13800138000')
  await page.getByRole('button', { name: '获取验证码' }).click()
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  await page.getByLabel('六位验证码').fill('482913')
  const submit = page.getByRole('button', { name: '登录', exact: true })
  await expect(submit).toBeDisabled()
  await page.getByRole('checkbox', { name: /我已阅读并同意/ }).check()
  await expect(submit).toBeEnabled()
  await page.getByLabel('六位验证码').focus()
  // 缺省的扫码页先取过一次码；这一页只发了一次验证码，还没提交登录。
  expect(writes.filter((path) => path.startsWith('/api/identity/codes'))).toEqual(['/api/identity/codes'])
  await check(page, '04-sms-countdown', csp)
})

test('邮箱：还没填验证码，按钮置灰', async ({ page }) => {
  const { csp } = await serve(page)
  await page.goto(entry)
  await page.getByRole('button', { name: '邮箱' }).click()
  await page.getByLabel('邮箱').fill('linxiaozhou@huachen.example')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
  await page.getByRole('heading', { name: '邮箱登录' }).focus()
  await check(page, '05-email-empty-code', csp)
})

test('企业 SSO：缺省填好配置的企业域名', async ({ page }) => {
  const { csp } = await serve(page)
  await page.goto(entry)
  await page.getByRole('button', { name: '企业 SSO' }).click()
  await expect(page.getByLabel('企业域名', { exact: true })).toHaveValue('huachen')
  await expect(page.getByText('已按管理员的配置填好，也可以改成别的企业')).toBeVisible()
  await page.getByRole('checkbox', { name: /我已阅读并同意/ }).check()
  await page.getByRole('heading', { name: 'SSO 登录' }).focus()
  await check(page, '06-sso-domain', csp)
})

test('企业 SSO：按企业名称搜索', async ({ page }) => {
  const { csp } = await serve(page)
  await page.goto(entry)
  await page.getByRole('button', { name: '企业 SSO' }).click()
  await page.getByRole('tab', { name: '搜索企业域名' }).click()
  await page.getByLabel('企业名称').fill('华辰')
  await page.getByRole('button', { name: /华辰精工科技有限公司/ }).click()
  await page.getByRole('checkbox', { name: /我已阅读并同意/ }).check()
  await expect(page.getByRole('button', { name: '前往企业登录页面' })).toBeEnabled()
  await page.getByLabel('企业名称').focus()
  await check(page, '07-sso-search', csp)
})

test('账号密码出现在「其他登录方式」里时的页面', async ({ page }) => {
  const { csp } = await serve(page, { methods: ['wechat', 'sms', 'email', 'sso', 'password'] })
  await page.goto(entry)
  await page.getByRole('button', { name: '账号密码' }).click()
  await expect(page.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  await check(page, '08-password', csp)
})

test('切换工作空间与确认登录：同样的卡片外壳', async ({ page }) => {
  const { csp } = await serve(page)
  await page.goto(origin + '/login/select-tenant?return_url=' + encodeURIComponent(authorize))
  await expect(page.getByRole('button', { name: '华辰智能装备' })).toBeVisible()
  await check(page, '09-select-tenant', csp)
  await page.goto(origin + '/login/consent?flow=q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk&return_url=' + encodeURIComponent(authorize))
  await expect(page.getByTestId('identity-consent')).toBeVisible()
  await check(page, '10-consent', csp)
})

test('深色：卡片不坏', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  const { csp } = await serve(page)
  await page.goto(entry)
  await page.getByRole('button', { name: '手机号' }).click()
  await check(page, '11-dark-sms', csp)
})

test('矮窗口：卡片比视口高时整页滚动', async ({ page }) => {
  await page.setViewportSize({ width: 472, height: 420 })
  const { csp } = await serve(page)
  await page.goto(entry)
  await expect(page.getByRole('heading', { name: '微信扫码登录' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true)
  await page.mouse.wheel(0, 400)
  await expect(page.getByText('登录即表示已阅读并同意')).toBeInViewport()
  expect(csp).toEqual([])
})
