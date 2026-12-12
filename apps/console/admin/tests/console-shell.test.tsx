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
const computeInferenceApp = {
  code: 'compute_inference',
  name: '算力与推理',
  kind: 'official' as const,
  icon: 'bi:gpu-card',
  entryUrl: '/admin/?app=compute_inference&section=models',
  description: '模型管理与算力推理应用',
  deliveryMode: 'builtin_plugin' as const,
  openMode: 'embed_menu' as const,
}
function testApi(enableCompute = true) {
  return {
    ...createApi(), session: vi.fn(async () => ({ subject: 'operator', displayName: '管理员' })),
    catalog: vi.fn(async () => emptyCatalog), integrations: vi.fn(async () => integrations),
    consoleAccess: vi.fn(async () => ({
      allowed: true,
      hasConsoleMenus: true,
      isPlatform: true,
      isAdministrator: true,
      workspaceName: '平台管理',
      consoleMenuIds: [],
      authorizedApps: enableCompute ? [computeInferenceApp] : [],
    })),
  }
}
beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

async function renderShell(search = '?section=models', enableCompute = true) {
  history.replaceState(null, '', '/admin/' + search)
  const api = testApi(enableCompute)
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: search ? '模型服务' : '你好，管理员' })
  return host
}

const sidebar = () => screen.getByRole('complementary', { name: '管理端侧栏' })
const toolbarAccountButton = () => screen.getByRole('button', { name: /^账号菜单/ })

async function openMenu(user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement) {
  await user.click(trigger)
  return screen.findByRole('menu')
}

// jsdom 不算 CSS 锚点定位，这里核对交给菜单的方向：DSH 的菜单把它写在弹出层的 data-anchor-* 上。
it('侧栏左下角不放置冗余账号栏，唯一账号菜单位于右上角顶栏并向下右对齐展开', async () => {
  const user = userEvent.setup()
  const host = await renderShell()
  expect(within(sidebar()).queryByRole('button', { name: /^账号菜单/ })).toBeNull()
  expect(within(sidebar()).queryByText('平台身份')).toBeNull()

  const toolbarTrigger = toolbarAccountButton()
  expect(sidebar().contains(toolbarTrigger)).toBe(false)
  const toolbarMenu = await openMenu(user, toolbarTrigger)
  expect(toolbarMenu.dataset.anchorSide).toBe('bottom')
  expect(toolbarMenu.dataset.anchorAlign).toBe('end')
  expect(toolbarMenu.hasAttribute('data-match-anchor-width')).toBe(false)
  host.dispose()
})

it('侧栏没有工作空间卡片，切换工作空间从顶栏账号菜单进，菜单第一行写着是谁、在哪个工作空间', async () => {
  const user = userEvent.setup()
  const host = await renderShell()
  expect(within(sidebar()).queryByRole('link', { name: /切换工作空间/ })).toBeNull()
  expect(within(sidebar()).queryByText('当前工作空间')).toBeNull()
  const menu = await openMenu(user, toolbarAccountButton())
  expect(within(menu).getByText('管理员 · 平台管理')).toBeTruthy()
  expect(within(menu).getByRole('menuitem', { name: '切换工作空间' })).toBeTruthy()
  host.dispose()
})

it('侧栏收起时左下角同样没有账号按钮，右上角顶栏账号菜单保持正常展开', async () => {
  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ collapsed: true }))
  const user = userEvent.setup()
  const host = await renderShell()
  expect(within(sidebar()).queryByRole('button', { name: /^账号菜单/ })).toBeNull()
  const menu = await openMenu(user, toolbarAccountButton())
  expect(menu.dataset.anchorSide).toBe('bottom')
  expect(menu.dataset.anchorAlign).toBe('end')
  host.dispose()
})

it('控制台仅含单个概览菜单时隐藏左侧导航栏，切换多菜单模块展开侧栏、点回控制台直达概览并收起侧栏', async () => {
  const user = userEvent.setup()
  const host = await renderShell('')
  expect(screen.queryByRole('complementary', { name: '管理端侧栏' })).toBeNull()
  expect(screen.queryByRole('navigation', { name: '管理端导航' })).toBeNull()
  expect(screen.queryByRole('button', { name: /收起侧栏|展开侧栏/ })).toBeNull()

  await user.click(screen.getByRole('button', { name: '算力与推理' }))
  const nav = screen.getByRole('navigation', { name: '管理端导航' })
  expect(sidebar()).toBeTruthy()
  expect(screen.getByRole('button', { name: '收起侧栏' })).toBeTruthy()
  await user.click(within(nav).getByRole('link', { name: '模型服务' }))
  await screen.findByRole('heading', { name: '模型服务' })
  expect(location.search).toBe('?section=models')

  await user.click(screen.getByRole('button', { name: '控制台' }))
  await screen.findByRole('heading', { name: '你好，管理员' })
  expect(location.search).toBe('')
  expect(screen.queryByRole('complementary', { name: '管理端侧栏' })).toBeNull()

  // 双列菜单布局下，控制台仅保留一级模块窄轨，不展开二级菜单列，点击控制台同样直达概览
  await user.click(screen.getByRole('button', { name: '偏好设置' }))
  const drawer = within(screen.getByRole('dialog', { name: '偏好设置' }))
  await user.click(drawer.getByRole('button', { name: '布局与标签栏' }))
  await user.click(drawer.getByRole('button', { name: '双列菜单' }))
  await user.click(drawer.getByRole('button', { name: '关闭偏好设置' }))
  expect(sidebar().closest('.console-shell')?.getAttribute('data-single-page')).toBe('true')
  expect(screen.queryByRole('navigation', { name: '管理端导航' })).toBeNull()

  const rail = within(screen.getByRole('group', { name: '一级模块' }))
  await user.click(rail.getByRole('button', { name: '算力与推理' }))
  await user.click(within(screen.getByRole('navigation', { name: '管理端导航' })).getByRole('link', { name: '模型服务' }))
  await screen.findByRole('heading', { name: '模型服务' })
  await user.click(rail.getByRole('button', { name: '控制台' }))
  await screen.findByRole('heading', { name: '你好，管理员' })
  expect(screen.queryByRole('navigation', { name: '管理端导航' })).toBeNull()
  host.dispose()
})

it('最低配置下未安装插件应用时顶栏仅展示控制台、应用中心、集成中心与系统管理，账号菜单隐藏保险库', async () => {
  const user = userEvent.setup()
  const host = await renderShell('', false)
  const topNav = within(screen.getByRole('navigation', { name: '一级模块' }))
  expect(topNav.getAllByRole('button').map(btn => btn.textContent)).toEqual([
    '控制台',
    '应用中心',
    '集成中心',
    '系统管理',
  ])
  expect(topNav.queryByRole('button', { name: '算力与推理' })).toBeNull()
  expect(topNav.queryByRole('button', { name: '智能中心' })).toBeNull()
  const menu = await openMenu(user, toolbarAccountButton())
  expect(within(menu).queryByRole('menuitem', { name: '个人中心 · 保险库' })).toBeNull()
  host.dispose()
})
