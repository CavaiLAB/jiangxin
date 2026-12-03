import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { accessible, collectCspViolations, connectorLanding, fillLogin, identity, openLogin, operatorApi, person, rp, startDex, temporaryPassword, temporaryUsername } from './support.ts'
import { fillSecret } from './secret.ts'

// 认证页各个状态的截图：宽屏与 375 宽，浅色与深色，中文；英文至少有登录页。截图前在同一配色下扫一次 axe（深色的对比度也要过）。
// 全部是真实的身份服务给出的状态：强制改密和确认绑定都停在那一步不提交，所以四种视口与配色可以反复进同一个状态。
// 截图里没有口令：口令框是掩码，「显示密码」不点。

const dir = resolve(process.env.JX_AUTH_E2E_SHOTS ?? 'test-results/shots')
mkdirSync(dir, { recursive: true })

collectCspViolations()
test.describe.configure({ mode: 'serial' })

// 两个状态账号，只在内存里：锁定中的临时账号；被运营重置了密码、等着强制改密的丙方管理员。
const locked = { username: temporaryUsername('jxshot'), password: temporaryPassword() }
const third = { username: person('third').username, password: temporaryPassword() }

test.beforeAll(async ({ browser }) => {
  const operator = await operatorApi(browser)
  try {
    await operator.createAccount(locked)
    await operator.resetAdminPassword('gamma', third.password)
  } finally {
    await operator.close()
  }
  const context = await browser.newContext({ baseURL: rp, ignoreHTTPSErrors: true, locale: 'zh-CN' })
  try {
    const page = await context.newPage()
    await openLogin(page)
    for (let attempt = 0; attempt < 6; attempt++) {
      const answered = page.waitForResponse(response => response.url() === `${identity}/api/identity/login`)
      await fillLogin(page, { username: locked.username, password: temporaryPassword() })
      if ((await answered).status() === 423) break
    }
  } finally {
    await context.close()
  }
})

const variants = [
  { width: 'wide', viewport: { width: 1440, height: 900 }, scheme: 'light' },
  { width: 'wide', viewport: { width: 1440, height: 900 }, scheme: 'dark' },
  { width: '375', viewport: { width: 375, height: 812 }, scheme: 'light' },
  { width: '375', viewport: { width: 375, height: 812 }, scheme: 'dark' },
] as const

for (const variant of variants) {
  const suffix = `${variant.width}_${variant.scheme}`
  const shot = async (page: Page, name: string) => {
    // 指针挪到角上（品牌栏或顶栏），截图里不带悬停态。
    await page.mouse.move(0, 0)
    await accessible(page, `${name}_${suffix}`)
    await page.screenshot({ path: join(dir, `${name}_${suffix}.png`), fullPage: true, animations: 'disabled' })
  }

  test.describe(`${variant.width} ${variant.scheme}`, () => {
    test.use({ viewport: variant.viewport, colorScheme: variant.scheme })

    test(`中文 ${suffix}`, async ({ page }) => {
      await page.goto(`${identity}/login`)
      await expect(page.getByTestId('identity-invalid-entry')).toBeVisible()
      await shot(page, 'invalid-entry_zh')

      await openLogin(page)
      await expect(page.getByRole('heading', { name: '账号密码登录' })).toBeFocused()
      await shot(page, 'login_zh')

      await page.getByRole('button', { name: '企业 SSO' }).click()
      await expect(page.getByLabel('企业域名', { exact: true })).toBeVisible()
      await shot(page, 'login-sso-panel_zh')

      await openLogin(page)
      await fillLogin(page, { username: 'nobody', password: temporaryPassword() })
      await expect(page.getByTestId('identity-login-error')).toHaveText('账号或密码不正确。')
      await shot(page, 'error-wrong-password_zh')

      await page.getByLabel('用户名、手机号或邮箱').fill(locked.username)
      await fillSecret(page.getByLabel('密码', { exact: true }), temporaryPassword())
      await page.getByRole('button', { name: '登录', exact: true }).click()
      await expect(page.getByTestId('identity-login-error')).toContainText('已暂时锁定')
      await shot(page, 'error-locked_zh')

      await openLogin(page)
      await fillLogin(page, person('owner'))
      await expect(page.getByRole('heading', { name: '选择要进入的工作空间', exact: true })).toBeVisible()
      await shot(page, 'select-workspace_zh')

      await openLogin(page)
      await fillLogin(page, third)
      await expect(page.getByRole('heading', { name: '设置新密码', exact: true })).toBeVisible()
      await shot(page, 'forced-password-change_zh')

      // 乙方没有绑定过这个上游身份：落点停在确认绑定。
      await openLogin(page)
      await startDex(page, 'beta')
      await expect(page).toHaveURL(connectorLanding)
      await expect(page.getByTestId('identity-connector-bind')).toBeVisible()
      await shot(page, 'connector-bind_zh')

      await page.goto(`${identity}/login/connector/dex`)
      await expect(page.getByTestId('identity-connector-error')).toBeVisible()
      await shot(page, 'connector-error_zh')
    })

    test.describe('英文', () => {
      test.use({ locale: 'en-US' })

      test(`英文 ${suffix}`, async ({ page }) => {
        await openLogin(page)
        await expect(page.getByRole('heading', { name: 'Sign in with password', exact: true })).toBeVisible()
        await shot(page, 'login_en')

        await page.getByLabel('Username, phone or email').fill('nobody')
        await fillSecret(page.getByLabel('Password', { exact: true }), temporaryPassword())
        await page.getByRole('checkbox').check()
        await page.getByRole('button', { name: 'Sign in', exact: true }).click()
        await expect(page.getByTestId('identity-login-error')).toHaveText('The account or password is incorrect.')
        await shot(page, 'error-wrong-password_en')

        await openLogin(page)
        await page.getByLabel('Username, phone or email').fill(person('owner').username)
        await fillSecret(page.getByLabel('Password', { exact: true }), person('owner').password)
        await page.getByRole('checkbox').check()
        await page.getByRole('button', { name: 'Sign in', exact: true }).click()
        await expect(page.getByRole('heading', { name: 'Choose a workspace', exact: true })).toBeVisible()
        await shot(page, 'select-workspace_en')
      })
    })
  })
}
