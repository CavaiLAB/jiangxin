// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Integrations } from '@jx/integrations'
import { App } from '../src/App'
import { createApi, type Catalog } from '../src/api'
import { APPEARANCE_STORAGE_KEY } from '../src/appearance'
import { createConsoleHost } from '../src/host'

const integrations: Integrations = {
  revision: 1, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null },
}
const emptyCatalog: Catalog = { upstreams: [], models: [] }
function testApi() {
  return {
    ...createApi(), session: vi.fn(async () => ({ subject: 'operator', displayName: '管理员' })),
    catalog: vi.fn(async () => emptyCatalog), integrations: vi.fn(async () => integrations),
  }
}
beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

async function renderShell() {
  const api = testApi()
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '你好，管理员' })
  return host
}

const sidebar = () => screen.getByRole('complementary', { name: '管理端侧栏' })
const accountButtons = () => screen.getAllByRole('button', { name: /^账号菜单/ })

async function openMenu(user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement) {
  await user.click(trigger)
  return screen.findByRole('menu')
}

async function closeMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
}

// jsdom 不算 CSS 锚点定位，这里核对交给菜单的方向：DSH 的菜单把它写在弹出层的 data-anchor-* 上。
it('侧栏底部的账号菜单往上开、左边对齐、至少和按钮一样宽，右上角的往下开、右边对齐', async () => {
  const user = userEvent.setup()
  const host = await renderShell()
  const sidebarMenu = await openMenu(user, within(sidebar()).getByRole('button', { name: /^账号菜单/ }))
  expect(sidebarMenu.dataset.anchorSide).toBe('top')
  expect(sidebarMenu.dataset.anchorAlign).toBe('start')
  expect(sidebarMenu.hasAttribute('data-match-anchor-width')).toBe(true)
  await closeMenu(user)

  const toolbarTrigger = accountButtons().find(button => !sidebar().contains(button))!
  const toolbarMenu = await openMenu(user, toolbarTrigger)
  expect(toolbarMenu.dataset.anchorSide).toBe('bottom')
  expect(toolbarMenu.dataset.anchorAlign).toBe('end')
  expect(toolbarMenu.hasAttribute('data-match-anchor-width')).toBe(false)
  host.dispose()
})

it('侧栏顶部没有工作空间卡片，切换工作空间从账号菜单进，菜单第一行写着是谁、在哪个工作空间', async () => {
  const user = userEvent.setup()
  const host = await renderShell()
  expect(within(sidebar()).queryByRole('link', { name: /切换工作空间/ })).toBeNull()
  expect(within(sidebar()).queryByText('当前工作空间')).toBeNull()
  const menu = await openMenu(user, within(sidebar()).getByRole('button', { name: /^账号菜单/ }))
  expect(within(menu).getByText('管理员 · 平台管理')).toBeTruthy()
  expect(within(menu).getByRole('menuitem', { name: '切换工作空间' })).toBeTruthy()
  host.dispose()
})

it('侧栏收起时账号菜单仍贴着按钮往上开，宽度按内容，不跟只剩头像的按钮一样窄', async () => {
  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ collapsed: true }))
  const user = userEvent.setup()
  const host = await renderShell()
  const menu = await openMenu(user, within(sidebar()).getByRole('button', { name: /^账号菜单/ }))
  expect(menu.dataset.anchorSide).toBe('top')
  expect(menu.dataset.anchorAlign).toBe('start')
  expect(menu.hasAttribute('data-match-anchor-width')).toBe(false)
  host.dispose()
})
