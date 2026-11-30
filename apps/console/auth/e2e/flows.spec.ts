import { expect, test } from '@playwright/test'
import {
  accessible, collectCspViolations, connectorLanding, expectVisibleFocus, expectWellFormedCalls, fillLogin, home, identity, loginPage, noLeak, observe, openLogin, openSession,
  operatorApi, person, rp, selectPage, startDex, temporaryPassword, temporaryUsername, tenant,
} from './support.ts'
import { fillSecret } from './secret.ts'

// 对真实的 Kun 身份服务跑认证页（README「验收」）：外壳（网关 BFF）是依赖方，身份服务托管本应用的构建产物。
// 每条用例结束都核对零 CSP 违规；走过的页面各扫一次 axe；涉及票据的流程核对票据没有进存储和地址、请求体只有规定的字段、每个 POST 前都新取了防伪令牌。

collectCspViolations()
test.describe.configure({ mode: 'serial' })

const acme = tenant('acme')
const beta = tenant('beta')
const gamma = tenant('gamma')

test('主流程：外壳 → 登录 → 选择工作空间 → 回到外壳 → 经选择页切换 → 退出后重新登录', async ({ page }) => {
  const seen = observe(page)
  const owner = person('owner')
  const card = page.getByTestId('shell-session')

  // 1. 外壳没有会话：顶层跳到身份服务的同源登录页。
  await openLogin(page)
  await expect(page.getByRole('heading', { name: '欢迎登录匠心', exact: true })).toBeVisible()
  await expect(page).toHaveTitle('登录 · 匠心工业智能体平台')
  await accessible(page, '登录页')

  // 2. 演示用户属于三家企业：同一页换成选择，地址不变。
  await fillLogin(page, owner)
  await expect(page.getByRole('heading', { name: '选择要进入的工作空间', exact: true })).toBeVisible()
  await expect(page).toHaveURL(loginPage)
  await expect(page).toHaveTitle('选择工作空间 · 匠心工业智能体平台')
  await accessible(page, '选择工作空间')
  await noLeak(page, '选择工作空间', seen)
  expect(seen.tickets.size, '身份服务发了选择票据').toBe(1)

  // 3. 选甲方 → 回到授权请求签码 → 外壳：当前的人和企业。
  await page.getByRole('button', { name: acme.name, exact: true }).click()
  await expect(page).toHaveURL(home)
  await expect(page.getByTestId('shell-workspace')).toContainText(acme.name)
  await openSession(page)
  await expect(card.locator('[data-field=displayName]')).toHaveText(owner.displayName)
  const tenantA = await card.locator('[data-field=tenantId]').textContent()
  expect(tenantA).toMatch(/^[0-9a-f-]{36}$/)
  await noLeak(page, '登录后', seen)

  // 4. 切换租户：外壳带 prompt=select_account 发授权请求 → 身份服务的选择页 → 乙方 → 新授权码 → 外壳换成乙方的会话。
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '切换租户' }).click()
  await expect(page).toHaveURL(selectPage)
  await expect(page.getByRole('heading', { name: '选择要进入的工作空间', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '取消，回到应用', exact: true })).toBeVisible()
  await accessible(page, '切换工作空间')
  await noLeak(page, '切换工作空间', seen)
  await page.getByRole('button', { name: beta.name, exact: true }).click()
  await expect(page).toHaveURL(home)
  await expect(page.getByTestId('shell-workspace')).toContainText(beta.name)
  await openSession(page)
  await expect(card.locator('[data-field=displayName]')).toHaveText('演示用户（乙方）')
  const tenantB = await card.locator('[data-field=tenantId]').textContent()
  expect(tenantB).toMatch(/^[0-9a-f-]{36}$/)
  expect(tenantB).not.toBe(tenantA)

  // 5. 退出：网关只结束自己的会话。点「登录」时身份服务的账号 Cookie 还在，直接签码回到原来的页面，不经过登录页。
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  const signedOut = page.getByTestId('shell-signed-out')
  await expect(signedOut).toBeVisible()
  await signedOut.getByRole('button').click()
  await expect(page).toHaveURL(`${rp}/session`)
  await expect(card.locator('[data-field=displayName]')).toHaveText('演示用户（乙方）')

  // 6. 换一个浏览器（清掉全部 Cookie）重新登录：又出现登录页，这次进丙方。
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await expect(signedOut).toBeVisible()
  await page.context().clearCookies()
  await openLogin(page)
  await fillLogin(page, owner)
  await page.getByRole('button', { name: gamma.name, exact: true }).click()
  await expect(page).toHaveURL(home)
  await openSession(page)
  await expect(card.locator('[data-field=displayName]')).toHaveText('演示用户（丙方）')

  expectWellFormedCalls(seen)
  expect(seen.calls.filter(call => call.method === 'POST').map(call => call.path)).toEqual([
    '/api/identity/login', '/api/identity/login/select', '/api/identity/session/switch', '/api/identity/login/select', '/api/identity/login', '/api/identity/login/select',
  ])
  await noLeak(page, '全程', seen)
})

test('强制改密：运营重置丙方管理员的密码 → 临时密码登录 → 先设新密码（太短的照规则说）→ 回到外壳', async ({ page, browser }) => {
  const seen = observe(page)
  const third = person('third')
  const temporary = temporaryPassword()
  const operator = await operatorApi(browser)
  try {
    await operator.resetAdminPassword(gamma.code, temporary)
  } finally {
    await operator.close()
  }

  await openLogin(page)
  await fillLogin(page, { username: third.username, password: temporary })
  await expect(page.getByRole('heading', { name: '设置新密码', exact: true })).toBeVisible()
  await expect(page).toHaveURL(loginPage)
  await expect(page).toHaveTitle('设置新密码 · 匠心工业智能体平台')
  await accessible(page, '设置新密码')

  // 两次不一致：就近提示，不发请求。
  const posts = () => seen.calls.filter(call => call.method === 'POST').length
  const before = posts()
  await fillSecret(page.getByLabel('新密码', { exact: true }), temporaryPassword())
  await fillSecret(page.getByLabel('确认新密码', { exact: true }), temporaryPassword())
  await page.getByRole('button', { name: '保存并继续', exact: true }).click()
  await expect(page.getByText('两次输入的新密码不一致。')).toBeVisible()
  expect(posts()).toBe(before)

  // 太短：身份服务按密码策略拒绝，页面照规则说，留在这一步。
  await fillSecret(page.getByLabel('新密码', { exact: true }), 'short1')
  await fillSecret(page.getByLabel('确认新密码', { exact: true }), 'short1')
  await page.getByRole('button', { name: '保存并继续', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: '新密码至少要 8 个字符。' })).toBeVisible()
  await expect(page.getByLabel('新密码', { exact: true })).toHaveValue('')
  await accessible(page, '设置新密码（策略不过）')

  const fresh = temporaryPassword()
  await fillSecret(page.getByLabel('新密码', { exact: true }), fresh)
  await fillSecret(page.getByLabel('确认新密码', { exact: true }), fresh)
  await page.getByRole('button', { name: '保存并继续', exact: true }).click()
  // 丙方管理员只属于丙方：改完直接回到外壳。
  await expect(page).toHaveURL(home)
  await openSession(page)
  await expect(page.getByTestId('shell-session').locator('[data-field=displayName]')).toHaveText(third.displayName)
  expectWellFormedCalls(seen)
  await noLeak(page, '强制改密以后', seen)
})

test('强制改密以后没有可进的企业：回到登录视图说明原因', async ({ page, browser }) => {
  const seen = observe(page)
  const account = { username: temporaryUsername('jxauth'), password: temporaryPassword() }
  const operator = await operatorApi(browser)
  try {
    await operator.createAccount(account)
  } finally {
    await operator.close()
  }
  await openLogin(page)
  await fillLogin(page, account)
  await expect(page.getByRole('heading', { name: '设置新密码', exact: true })).toBeVisible()
  const fresh = temporaryPassword()
  await fillSecret(page.getByLabel('新密码', { exact: true }), fresh)
  await fillSecret(page.getByLabel('确认新密码', { exact: true }), fresh)
  await page.getByRole('button', { name: '保存并继续', exact: true }).click()
  await expect(page.getByTestId('identity-login-error')).toHaveText('这个账号还没有加入任何企业，请联系企业管理员。')
  await expect(page.getByRole('heading', { name: '欢迎登录匠心', exact: true })).toBeFocused()
  await accessible(page, '没有可进的企业')
  expectWellFormedCalls(seen)
  await noLeak(page, '没有可进的企业', seen)
})

test('账号或密码不正确：不存在的账号和错的密码是同一句；清掉密码、焦点回到密码框', async ({ page }) => {
  await openLogin(page)
  const alert = page.getByTestId('identity-login-error')
  const password = page.getByLabel('密码', { exact: true })

  const missing = page.waitForResponse(response => response.url() === `${identity}/api/identity/login`)
  await fillLogin(page, { username: temporaryUsername('nobody'), password: temporaryPassword() })
  expect((await missing).status()).toBe(401)
  await expect(alert).toHaveText('账号或密码不正确。')
  await expect(password).toHaveValue('')
  await expect(password).toBeFocused()
  await accessible(page, '账号或密码不正确')

  const wrong = page.waitForResponse(response => response.url() === `${identity}/api/identity/login`)
  await fillLogin(page, { username: person('second').username, password: temporaryPassword() })
  expect((await wrong).status()).toBe(401)
  await expect(alert).toHaveText('账号或密码不正确。')
  await expect(password).toHaveValue('')
})

test('锁定：连续输错到阈值，读 Retry-After 说要等多久', async ({ page, browser }) => {
  const account = { username: temporaryUsername('jxlock'), password: temporaryPassword() }
  const operator = await operatorApi(browser)
  try {
    await operator.createAccount(account)
  } finally {
    await operator.close()
  }
  await openLogin(page)
  const alert = page.getByTestId('identity-login-error')
  let locked: { status: number; retryAfter: string | null } | null = null
  for (let attempt = 1; attempt <= 6 && !locked; attempt++) {
    const answered = page.waitForResponse(response => response.url() === `${identity}/api/identity/login`)
    await fillLogin(page, { username: account.username, password: temporaryPassword() })
    const response = await answered
    if (response.status() === 423) locked = { status: response.status(), retryAfter: response.headers()['retry-after'] ?? null }
    else expect(response.status(), `第 ${attempt} 次`).toBe(401)
    await expect(alert).toBeVisible()
  }
  expect(locked, '输错到阈值以后锁定').not.toBeNull()
  expect(Number(locked!.retryAfter)).toBeGreaterThan(60)
  await expect(alert).toHaveText(/^尝试次数过多，账号已暂时锁定。请 \d+ 分钟后再试，或联系管理员。$/)
  await accessible(page, '账号锁定')
})

test('无效入口：没有授权请求、跨源、非授权端点、带令牌参数，选择页没有 return_url，不认识的路径', async ({ page }) => {
  const entries = [
    '/login',
    '/login?ReturnUrl=https%3A%2F%2Fevil.example%2F',
    '/login?ReturnUrl=%2Fsomewhere%3Fclient_id%3Dqian-shell',
    '/login?ReturnUrl=%2Fconnect%2Fauthorize%3Faccess_token%3Dx',
    '/login/select-tenant',
    '/login/no-such-page',
  ]
  for (const [index, entry] of entries.entries()) {
    await page.goto(identity + entry)
    await expect(page.getByTestId('identity-invalid-entry'), entry).toBeVisible()
    await expect(page.getByLabel('密码', { exact: true })).toHaveCount(0)
    await expect(page).toHaveTitle('登录入口无效 · 匠心工业智能体平台')
    if (index === 0) await accessible(page, '入口无效')
  }
})

test('单点登录：填租户代码 → 上游 Dex → 落点确认绑定（先验证身份）→ 回到外壳；再走一遍直接进入', async ({ page }) => {
  const seen = observe(page)
  const owner = person('owner')
  await openLogin(page)
  await page.getByTestId('identity-sso').click()
  await expect(page.getByTestId('identity-connectors')).toBeVisible()
  await accessible(page, '单点登录面板')
  // 没填租户代码就点连接器：只提示，不发起。
  await page.getByTestId('identity-connectors').getByRole('button', { name: 'Dex 本机身份源' }).click()
  await expect(page.getByText('请先填写租户代码。')).toBeVisible()
  await expect(page.getByTestId('identity-connectors').getByLabel('租户代码')).toBeFocused()
  await page.getByTestId('identity-sso').click()

  await startDex(page, acme.code)
  // 联调环境每次启动都从空库开始，第一遍一定要确认绑定；同一个环境里重跑时绑定已经有了，落点直接回外壳，记一条说明。
  const bind = page.getByTestId('identity-connector-bind')
  await expect(bind.or(page.getByTestId('shell-home'))).toBeVisible()
  if (await bind.isVisible()) {
    await expect(page).toHaveURL(connectorLanding)
    await expect(bind).toContainText('尚未绑定账号')
    await expect(page).toHaveTitle('单点登录 · 匠心工业智能体平台')
    await accessible(page, '确认绑定')
    await noLeak(page, '连接器落点', seen)
    await fillLogin(bind, owner)
    const link = bind.getByRole('button', { name: /^绑定到已验证账号/ })
    await expect(link).toContainText(owner.displayName)
    await accessible(page, '确认绑定（已验证）')
    await link.click()
  } else {
    test.info().annotations.push({ type: '说明', description: '甲方的绑定在这个联调环境里已经建过，这一遍没有经过确认绑定' })
  }
  await expect(page).toHaveURL(home)
  await openSession(page)
  await expect(page.getByTestId('shell-session').locator('[data-field=displayName]')).toHaveText(owner.displayName)

  // 再走一遍：清掉 Cookie，绑定已经有了，落点读到完成态就回授权请求，不再出现绑定卡片。
  await page.goto('about:blank')
  await page.context().clearCookies()
  await openLogin(page)
  await startDex(page, acme.code)
  await expect(page).toHaveURL(home)
  await openSession(page)
  await expect(page.getByTestId('shell-session').locator('[data-field=displayName]')).toHaveText(owner.displayName)
  expectWellFormedCalls(seen)
  await noLeak(page, '单点登录以后', seen)
})

test('键盘：登录页（展开单点登录）与选择工作空间，每个可聚焦的控件都有看得见的焦点框', async ({ page }) => {
  await openLogin(page)
  await page.getByTestId('identity-sso').click()
  await expect(page.getByTestId('identity-connectors').getByRole('button', { name: 'Dex 本机身份源' })).toBeVisible()
  const login = await expectVisibleFocus(page, '登录页')
  for (const expected of [/^input 用户名、手机号或邮箱$/, /^input 密码$/, /^button 显示密码$/, /^button 登录$/, /^button 单点登录$/, /^input 租户代码$/, /^button Dex 本机身份源$/, /^a 申请开通$/, /^button English$/]) {
    expect(login.some(name => expected.test(name)), `登录页的 Tab 顺序里有 ${expected}：${login.join(' / ')}`).toBe(true)
  }
  await page.getByLabel('用户名、手机号或邮箱').fill(person('owner').username)
  await fillSecret(page.getByLabel('密码', { exact: true }), person('owner').password)
  await page.getByLabel('密码', { exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: '选择要进入的工作空间', exact: true })).toBeVisible()
  const chooser = await expectVisibleFocus(page, '选择工作空间')
  for (const name of [acme.name, beta.name, gamma.name, '返回登录']) expect(chooser, chooser.join(' / ')).toContain(`button ${name}`)
})

test('单点登录的落点：没有 flow 或流程不存在，说明请回到应用重新登录', async ({ page }) => {
  for (const query of ['', '?flow=00000000-0000-4000-8000-000000000000']) {
    await page.goto(`${identity}/login/connector/dex${query}`)
    await expect(page.getByTestId('identity-connector-error')).toContainText('请回到应用重新登录')
  }
  await accessible(page, '落点出错')
})

test.describe('英文', () => {
  test.use({ locale: 'en-US' })

  test('英文界面：跟随浏览器语言；换语言只记住语言', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(loginPage)
    await expect(page.getByRole('heading', { name: 'Welcome to Jiangxin', exact: true })).toBeVisible()
    await expect(page).toHaveTitle('Sign in · Jiangxin')
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en-US')
    await accessible(page, '英文登录页')
    const missing = page.waitForResponse(response => response.url() === `${identity}/api/identity/login`)
    await page.getByLabel('Username, phone or email').fill(temporaryUsername('nobody'))
    await fillSecret(page.getByLabel('Password', { exact: true }), temporaryPassword())
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    expect((await missing).status()).toBe(401)
    await expect(page.getByTestId('identity-login-error')).toHaveText('The account or password is incorrect.')
    // 换成中文：已经显示的错误也换过来；本机存储里只有语言这一项。
    await page.getByRole('button', { name: '中文' }).click()
    await expect(page.getByRole('heading', { name: '欢迎登录匠心', exact: true })).toBeVisible()
    await expect(page.getByTestId('identity-login-error')).toHaveText('账号或密码不正确。')
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'jx.auth.locale': 'zh-CN' })
  })
})
