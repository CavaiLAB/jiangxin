import { screen } from '@testing-library/react'
import axe from 'axe-core'
import { beforeEach, describe, expect, it } from 'vitest'
import { fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

// 无障碍的自动检查：在 jsdom 里把认证页的各个页面渲染出来，用 axe-core 扫一遍，和浏览器流程一样
// 要求零 serious、零 critical（auth/e2e/support.ts 的 accessible）。jsdom 不做布局和绘制，
// 颜色对比度这类要看真实画面的规则在这里查不了，关掉；它们和键盘焦点框一起留在浏览器流程里查。

const LOGIN_URL = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`
const SWITCH_URL = `/login/select-tenant?return_url=${encodeURIComponent(AUTHORIZE)}`
const CONSENT_URL = `/login/consent?flow=q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk&return_url=${encodeURIComponent(AUTHORIZE)}`
const SETUP_URL = `/login/setup?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`

async function blockingViolations(): Promise<string[]> {
  const results = await axe.run(document, { rules: { 'color-contrast': { enabled: false } } })
  return results.violations
    .filter(violation => violation.impact === 'critical' || violation.impact === 'serious')
    .map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join('; ')}`)
}

beforeEach(() => {
  spyNavigation()
})

describe('认证页的无障碍自动检查（axe，零 serious、零 critical）', () => {
  it('登录页（中文）', async () => {
    renderAt(LOGIN_URL, fakeApi())
    await screen.findByRole('heading', { name: '企业级的 AI 原生平台。' })
    expect(await blockingViolations()).toEqual([])
  })

  it('登录页（英文）', async () => {
    renderAt(LOGIN_URL, fakeApi(), { locale: 'en-US' })
    await screen.findByRole('heading', { name: 'Welcome to Jiangxin' })
    expect(await blockingViolations()).toEqual([])
  })

  it('登录入口无效', async () => {
    renderAt('/login', fakeApi())
    await screen.findByTestId('identity-invalid-entry')
    expect(await blockingViolations()).toEqual([])
  })

  it('选择工作空间', async () => {
    renderAt(SWITCH_URL, fakeApi())
    await screen.findByRole('button', { name: '乙方贸易' })
    expect(await blockingViolations()).toEqual([])
  })

  it('确认登录', async () => {
    renderAt(CONSENT_URL, fakeApi())
    await screen.findByTestId('identity-consent')
    expect(await blockingViolations()).toEqual([])
  })

  it('首次初始化', async () => {
    renderAt(SETUP_URL, fakeApi({ firstRun: async () => 'local' }))
    await screen.findByLabelText('用户名')
    expect(await blockingViolations()).toEqual([])
  })
})
