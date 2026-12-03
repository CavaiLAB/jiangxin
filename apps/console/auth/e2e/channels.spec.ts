import { basename, join, resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { sampleWechatCode } from './wechat-bitmap.ts'
import { fillSecret } from './secret.ts'

// 运行真实构建产物，在浏览器的网络边界提供测试消息渠道。测试不向外部地址投递。
const origin = 'https://identity.example.test'
const authorize = '/connect/authorize?client_id=jx-workspace&response_type=code&state=sample'
const entry = origin + '/login?ReturnUrl=' + encodeURIComponent(authorize)
const flow = 'q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk'
const consentEntry = origin + '/login/consent?flow=' + flow + '&return_url=' + encodeURIComponent(authorize)
const bitmap = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGNg63TAihiGlgQAKnQzwR5exRIAAAAASUVORK5CYII='

/** 身份服务还没有新字段时的登录方式目录：只有四个开关。 */
const FLAGS_ONLY = { registration: true, email: true, sms: true, wechat: true }

async function serve(page: Page, start = entry, directory: Record<string, unknown> = FLAGS_ONLY, confirmScan = false) {
  const qrImage = confirmScan ? 'data:image/png;base64,' + bitmap : await sampleWechatCode(page)
  const csp: string[] = []
  const directoryQueries: string[] = []
  const writes: { path: string; data: Record<string, unknown> }[] = []
  let polls = 0
  let codes = 0
  await page.exposeFunction('recordCsp', (detail: string) => csp.push(detail))
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (event) => {
      void (window as unknown as { recordCsp(s: string): void }).recordCsp(event.violatedDirective)
    })
  )
  await page.route(origin + '/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path === '/login' || path === '/login/consent') return route.fulfill({ path: resolve('dist/auth/index.html'), contentType: 'text/html' })
    if (path.startsWith('/login/assets/')) return route.fulfill({ path: resolve('dist/auth/assets', basename(path)) })
    if (path === '/connect/authorize')
      return route.fulfill({ contentType: 'text/html', body: '<title>授权回调</title>' })
    if (req.method() === 'POST') {
      expect(req.headers()['x-verification']).toBe('sample')
      writes.push({ path, data: req.postDataJSON() as Record<string, unknown> })
    }
    switch (path) {
      case '/api/identity/login-methods':
        directoryQueries.push(new URL(req.url()).search)
        return route.fulfill({ json: directory })
      case '/api/identity/csrf':
        return route.fulfill({ json: { header: 'X-Verification', token: 'sample' } })
      case '/api/identity/codes':
        return route.fulfill({ json: { challenge_id: 'sent-' + ++codes, expires_in: 300, retry_after: 45 } })
      case '/api/identity/register/verify':
        return route.fulfill({ json: { status: 'registered' } })
      case '/api/identity/wechat/start':
        return route.fulfill({
          json: { challenge_id: 'qr', expires_in: 120, qr_image: qrImage },
        })
      case '/api/identity/wechat/status':
        if (!confirmScan || ++polls === 1) return route.fulfill({ json: { status: 'pending' } })
        return route.fulfill({ json: { status: 'authenticated' } })
      case '/api/identity/codes/login':
        return route.fulfill({
          json: {
            status: 'selection_required',
            ticket: 'select',
            choices: [
              {
                display_name: '测试成员',
                membership_id: 'member-a',
                tenant_id: 'org-a',
                tenant_code: 'workshop',
                tenant_name: '示例工厂',
              },
              {
                display_name: '测试成员',
                membership_id: 'member-b',
                tenant_id: 'org-b',
                tenant_code: 'lab',
                tenant_name: '示例实验室',
              },
            ],
          },
        })
      case '/api/identity/login/select':
        return route.fulfill({ json: { status: 'authenticated' } })
      case '/connect/consent':
        if (req.method() === 'POST')
          return route.fulfill({ json: { status: (req.postDataJSON() as { decision: string }).decision === 'allow' ? 'allowed' : 'denied' } })
        if (new URL(req.url()).searchParams.get('flow') !== flow) return route.fulfill({ status: 404, body: '' })
        return route.fulfill({
          json: {
            client: { id: 'jx-workspace', name: '示例桌面应用' },
            account: { display_name: '测试成员' },
            tenant: { id: 'org-a', name: '示例工厂' },
            platform: false,
            redirect: { host: '127.0.0.1:53124', loopback: true },
            expires_at: '2030-01-01T00:05:00Z',
          },
        })
      default:
        return route.fulfill({ status: 404, body: '' })
    }
  })
  await page.goto(start)
  return { csp, writes, directoryQueries }
}

async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).analyze()
  const issues = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(issues.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([])
}

test('桌面两步注册、六格验证码与重发倒计时', async ({ page }) => {
  await page.clock.install()
  const { csp, writes } = await serve(page, entry, { ...FLAGS_ONLY, wechat: false })
  await expect(page.getByRole('heading', { name: '账号密码登录' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: '注册账号' }).click()
  await page.getByLabel('邮箱', { exact: true }).fill('new@example.test')
  await page.getByLabel('用户名').fill('workshop-user')
  await fillSecret(page.getByLabel('创建密码'), 'sample-passphrase')
  await page.getByRole('button', { name: '继续' }).click()
  await expect(page.getByRole('heading', { name: '验证邮箱' })).toBeVisible()
  await expect(page.getByRole('button', { name: /秒后可重发/ })).toBeDisabled()
  await accessible(page)
  await expect(page.getByLabel('六位验证码')).toBeFocused()
  await page.getByLabel('六位验证码').fill('000001')
  await page.clock.fastForward(301_000)
  await expect(page.getByText('验证码已过期，请重新发送。')).toBeVisible()
  await expect(page.getByRole('button', { name: '验证邮箱并注册' })).toBeDisabled()
  await page.getByRole('button', { name: '重新发送' }).click()
  await expect(page.getByLabel('六位验证码')).toHaveValue('')
  await page.getByLabel('六位验证码').fill('012345')
  await page.getByRole('button', { name: '验证邮箱并注册' }).click()
  await expect(page.getByRole('heading', { name: '注册成功' })).toBeVisible()
  expect(writes).toEqual([
    {
      path: '/api/identity/codes',
      data: { client_id: 'jx-workspace', purpose: 'register', channel: 'email', identifier: 'new@example.test' },
    },
    {
      path: '/api/identity/codes',
      data: { client_id: 'jx-workspace', purpose: 'register', channel: 'email', identifier: 'new@example.test' },
    },
    {
      path: '/api/identity/register/verify',
      data: {
        client_id: 'jx-workspace',
        email: 'new@example.test',
        username: 'workshop-user',
        password: 'sample-passphrase',
        challenge_id: 'sent-2',
        code: '012345',
      },
    },
  ])
  expect(csp).toEqual([])
})

test('短信验证后只能进入服务端给出的工作空间', async ({ page }) => {
  const { csp, writes } = await serve(page, entry, { ...FLAGS_ONLY, wechat: false })
  await page.getByRole('button', { name: '手机号', exact: true }).click()
  await page.getByLabel('手机号', { exact: true }).fill('+12025550101')
  await page.getByRole('button', { name: '获取验证码' }).click()
  await page.getByLabel('六位验证码').fill('045013')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.getByRole('button', { name: '示例工厂' }).click()
  await expect(page).toHaveURL(origin + authorize)
  expect(writes[1]).toEqual({
    path: '/api/identity/codes/login',
    data: {
      client_id: 'jx-workspace',
      channel: 'sms',
      identifier: '+12025550101',
      challenge_id: 'sent-1',
      code: '045013',
    },
  })
  expect(csp).toEqual([])
})

test('深色微信扫码：在原 CSP 下绘制返回的位图，确认后回到原授权请求', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  const { csp, writes } = await serve(page, entry, FLAGS_ONLY, true)
  await accessible(page)
  const qr = page.getByRole('img', { name: '使用微信扫描此小程序码' })
  await expect(qr).toBeVisible()
  await expect
    .poll(() => qr.evaluate((el) => (el as HTMLCanvasElement).getContext('2d')?.getImageData(0, 0, 1, 1).data[1]))
    .toBe(137)
  await expect(page).toHaveURL(origin + authorize)
  expect(writes.filter((row) => row.path.endsWith('/status'))).toHaveLength(2)
  expect(csp).toEqual([])
})

for (const scheme of ['light', 'dark'] as const)
  test(`确认登录（${scheme}）：显示服务端给的应用、账号与工作空间，不自动提交，点「允许」才提交并回到授权请求`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    const { csp, writes } = await serve(page, consentEntry)
    const view = page.getByTestId('identity-consent')
    await expect(view.getByRole('heading', { level: 1, name: '确认登录' })).toBeFocused()
    await expect(view.getByText('示例桌面应用 请求用你的账号登录。')).toBeVisible()
    await expect(view.getByText('这台电脑上的本机程序（127.0.0.1:53124）')).toBeVisible()
    await expect(view.getByRole('button')).toHaveText(['拒绝', '允许'])
    await accessible(page)
    // 窄屏下两个按钮与四项内容都还在视口里。
    await page.setViewportSize({ width: 375, height: 800 })
    await expect(view.getByRole('button', { name: '允许' })).toBeInViewport()
    await accessible(page)
    // 停在页面上、直接按回车：没有任何提交。
    await page.keyboard.press('Enter')
    expect(writes).toEqual([])
    await expect(page).toHaveURL(consentEntry)
    await view.getByRole('button', { name: '允许' }).click()
    await expect(page).toHaveURL(origin + authorize)
    expect(writes).toEqual([{ path: '/connect/consent', data: { flow, decision: 'allow' } }])
    expect(csp).toEqual([])
  })

test('确认登录：点「拒绝」提交 deny；请求读不到时只说明已失效', async ({ page }) => {
  const { csp, writes } = await serve(page, consentEntry)
  await page.getByRole('button', { name: '拒绝' }).click()
  await expect(page).toHaveURL(origin + authorize)
  expect(writes).toEqual([{ path: '/connect/consent', data: { flow, decision: 'deny' } }])
  await page.goto(origin + '/login/consent?flow=expired-flow&return_url=' + encodeURIComponent(authorize))
  await expect(page.getByRole('heading', { level: 1, name: '这次登录请求已失效' })).toBeVisible()
  await expect(page.getByRole('button', { name: '允许' })).toHaveCount(0)
  await accessible(page)
  expect(csp).toEqual([])
})

// 网页登录页照后台配的登录方式（目录的 methods 与 terms）：全开、关掉账号密码各拍一张。
// 截图写到 JX_AUTH_E2E_SHOTS 指的目录，缺省 test-results/web-methods。
const webShots = process.env.JX_AUTH_E2E_SHOTS ?? 'test-results/web-methods'
const WEB_ALL = {
  ...FLAGS_ONLY,
  surface: 'web',
  methods: ['password', 'sms', 'wechat', 'email', 'sso'],
  terms: { service_url: 'https://legal.example.test/terms', privacy_url: 'https://legal.example.test/privacy' },
}

test('网页登录页照后台配置：全开，按顺序排，底部有协议', async ({ page }) => {
  const { csp, directoryQueries } = await serve(page, entry, WEB_ALL)
  await expect(page.getByRole('heading', { name: '微信扫码登录' })).toBeVisible()
  await expect(page.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeVisible()
  await expect(page.getByRole('list', { name: '其他登录方式' }).getByRole('button')).toHaveText(['账号密码', '手机号', '邮箱', '企业 SSO'])
  const card = page.getByRole('main')
  const bounds = await card.boundingBox()
  expect(bounds?.width).toBe(400)
  expect(Math.abs(bounds!.x + 200 - page.viewportSize()!.width / 2)).toBeLessThan(1)
  await expect(page.getByRole('link', { name: '服务条款' })).toHaveAttribute('target', '_blank')
  expect(directoryQueries).toEqual(['?client_id=jx-workspace'])
  await accessible(page)
  expect(csp).toEqual([])
  await page.mouse.move(0, 0)
  await page.screenshot({ path: join(webShots, 'web-all.png'), fullPage: true })
})

test('窄屏关闭微信和密码：手机号直接可用，仍可切换企业 SSO', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  const { csp, writes } = await serve(page, entry, { ...WEB_ALL, methods: ['sms', 'email', 'sso'] })
  await expect(page.getByRole('textbox', { name: '手机号', exact: true })).toBeVisible()
  await expect(page.getByRole('list', { name: '其他登录方式' }).getByRole('button')).toHaveText(['邮箱', '企业 SSO'])
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeDisabled()
  expect(writes.some(row => row.path.includes('/wechat/'))).toBe(false)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await accessible(page)
  await page.screenshot({ path: join(webShots, 'web-no-password.png'), fullPage: true })
  await page.getByRole('button', { name: '企业 SSO' }).click()
  await expect(page.getByLabel('企业域名', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '返回手机号' }).click()
  await expect(page.getByRole('heading', { name: '手机号登录' })).toBeVisible()
  expect(csp).toEqual([])
})
