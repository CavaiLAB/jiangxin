// @vitest-environment jsdom
import { passwordDestination, refreshPasswordSession } from '../src/account-password'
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

it('单页占位、折叠分组的鼠标/键盘操作和离开分组后的正文同步', async () => {
  const user = userEvent.setup()
  const host = await renderShell('')
  expect(screen.getByRole('button', { name: '当前模块无侧栏' })).toHaveProperty('disabled', true)
  await user.click(screen.getByRole('button', { name: '系统管理' }))
  await user.click(screen.getByRole('button', { name: '收起侧栏' }))
  const group = within(sidebar()).getByRole('button', { name: '系统权限' })
  await user.hover(group)
  expect(await screen.findByRole('region', { name: '系统权限子菜单' })).toBeTruthy()
  await user.click(group)
  await user.unhover(group)
  expect(group.getAttribute('aria-expanded')).toBe('true')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('region', { name: '系统权限子菜单' })).toBeNull()
  expect(document.activeElement).toBe(group)
  await user.keyboard('{Enter}')
  const list = await screen.findByRole('region', { name: '系统权限子菜单' })
  await waitFor(() => expect(list.contains(document.activeElement)).toBe(true))
  await user.click(within(list).getByRole('link', { name: '菜单管理' }))
  expect(location.search).toBe('?section=menus')
  expect(screen.queryByRole('region', { name: '系统权限子菜单' })).toBeNull()
  await user.click(group)
  await user.click(within(sidebar()).getByRole('button', { name: '系统设置' }))
  expect(await screen.findByRole('region', { name: '系统设置子菜单' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '集成中心' }))
  expect(screen.queryByRole('region', { name: '系统设置子菜单' })).toBeNull()
  expect(location.search).not.toContain('section=menus')
  await user.click(screen.getByRole('button', { name: '系统管理' }))
  expect(location.search).toBe('?section=menus')
  expect(screen.getByRole('tab', { name: '菜单管理', selected: true })).toBeTruthy()
  host.dispose()
})

it('英文导航与更多菜单、固定和收藏、最大化与 Esc 恢复始终操作当前页签', async () => {
  const user = userEvent.setup()
  const host = await renderShell()
  const click = (name: string) => user.click(screen.getByRole('button', { name }))
  await click('切换导航语言')
  expect(screen.getByText('Admin Console')).toBeTruthy()
  expect(screen.getByRole('tab', { name: 'Overview' })).toBeTruthy()
  expect(within(screen.getByRole('navigation', { name: '一级模块' })).getByRole('button', { name: 'Compute & Inference' })).toBeTruthy()
  const command = async (name: string) => {
    await click('More tab actions')
    await user.click(await screen.findByRole('menuitem', { name }))
  }
  await click('More tab actions')
  expect(await screen.findByRole('menuitem', { name: 'Close other tabs' })).toBeTruthy()
  await user.click(document.body)
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  await command('Pin')
  expect(within(screen.getByRole('tablist', { name: 'Workspace tabs' })).getByRole('tab', { selected: true }).parentElement?.dataset.pinned).toBe('true')
  await command('Unpin')
  await command('Add to favorites')
  await command('Remove from favorites')
  await command('Reload')
  await command('Maximize')
  expect(screen.getByRole('button', { name: 'Restore layout' })).toBeTruthy()
  await user.keyboard('{Control>}k{/Control}')
  expect(await screen.findByRole('dialog', { name: '全局搜索' })).toBeTruthy()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('button', { name: 'Restore layout' }).getAttribute('aria-keyshortcuts')).toBe('Escape')
  const closedSelect = document.createElement('div')
  closedSelect.setAttribute('role', 'listbox')
  closedSelect.hidden = true
  document.body.append(closedSelect)
  try { await user.keyboard('{Escape}') } finally { closedSelect.remove() }
  expect(await screen.findByRole('button', { name: 'Maximize workspace' })).toBeTruthy()
  await click('Maximize workspace')
  await click('Restore layout')
  await command('Close all tabs')
  expect(screen.getByRole('tab', { name: 'Overview', selected: true })).toBeTruthy()
  host.dispose()
})

it('个人中心无伪保存，账号可复制，改密前校验会话，只在身份服务页输入密码', async () => {
  const user = userEvent.setup()
  const host = await renderShell('')
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  vi.stubGlobal('fetch', vi.fn(async (path: string) => Response.json(
    path === '/auth/csrf' ? { headerName: 'X-Proof', token: 'never-export' }
      : path === '/auth/identity/csrf' ? { client_id: 'jx-admin', token: 'never-export' } : { subject: 'operator' })))
  try {
    await user.click(toolbarAccountButton())
    await user.click(await screen.findByRole('menuitem', { name: '个人中心' }))
    const personal = within(await screen.findByRole('dialog', { name: '个人中心 · 个人资料' }))
    const click = (name: string) => user.click(personal.getByRole('button', { name }))
    await click('复制账号 ID')
    expect(await navigator.clipboard.readText()).toBe('operator')
    expect(await personal.findByText('账号 ID 已复制')).toBeTruthy()
    for (const section of ['我的身份', '我的组织', '消息接收', '登录日志', '偏好设置', '个人资料', '账号安全']) {
      await click(section)
      expect(screen.getByRole('dialog', { name: '个人中心 · ' + section })).toBeTruthy()
      expect(personal.queryByRole('button', { name: '保存' })).toBeNull()
    }
    expect(personal.getByRole('button', { name: '锁定工作区' })).toBeTruthy()
    expect(personal.getByRole('button', { name: '切换工作空间' })).toBeTruthy()
    await click('修改密码')
    await click('取消')
    await click('修改密码')
    const destination = personal.getByRole('button', { name: '前往修改密码' }) as HTMLButtonElement
    await waitFor(() => expect(destination.disabled).toBe(false))
    expect(personal.queryByLabelText('当前密码')).toBeNull()
    await user.click(destination)
    expect(open).toHaveBeenCalledWith(location.origin + '/login/account/security#subject=operator&client_id=jx-admin',
      '_blank', 'noopener,noreferrer')
    expect(await personal.findByText(/请在新标签页完成修改/)).toBeTruthy()
    window.dispatchEvent(new Event('focus'))
    expect(await personal.findByText(/当前会话仍然有效/)).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith('/auth/session/refresh', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ 'X-Proof': 'never-export' }),
    }))
  } finally {
    open.mockRestore()
    host.dispose()
  }
})

it('身份服务只接受部署的安全原点，当前会话与入口不一致时阻止跳转', async () => {
  const signal = new AbortController().signal
  const session = { subject: 'someone', membershipId: 'm1' }
  const fetch = vi.fn(async (path: string) => Response.json(path === '/auth/session' ? session : { client_id: 'app' }))
  vi.stubGlobal('fetch', fetch)
  try {
    for (const value of ['http://unsafe.example', 'https://user@id.example', 'https://id.example/path']) {
      vi.stubEnv('JX_CONSOLE_IDENTITY_ORIGIN', value)
      await expect(passwordDestination(session, signal)).rejects.toThrow('地址无效')
    }
    expect(fetch).not.toHaveBeenCalled()
    vi.stubEnv('JX_CONSOLE_IDENTITY_ORIGIN', 'https://id.example/')
    await expect(passwordDestination({ ...session, subject: 'wrong' }, signal)).rejects.toThrow('账号已切换')
    await expect(passwordDestination({ ...session, membershipId: 'wrong' }, signal)).rejects.toThrow('账号已切换')
    expect((await passwordDestination(session, signal)).href).toBe('https://id.example/login/account/security#subject=someone&client_id=app&membership_id=m1')
    vi.stubEnv('JX_CONSOLE_IDENTITY_ORIGIN', '')
    vi.stubEnv('JX_ASPIRE_LOGIN_PORT', '56000')
    expect((await passwordDestination(session, signal)).origin).toBe('http://127.0.0.1:56000')
  } finally { vi.unstubAllEnvs() }
})

it('刷新失效、切换身份和网络错误各自处理', async () => {
  const signal = new AbortController().signal
  const session = { subject: 'someone' }
  const csrf = () => Response.json({ headerName: 'X-Proof', token: 'test-proof' })
  const denied = () => new Response(null, { status: 401 })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(denied()).mockResolvedValueOnce(csrf()).mockResolvedValueOnce(denied())
    .mockResolvedValueOnce(csrf()).mockResolvedValueOnce(Response.json({ subject: 'other' }))
    .mockResolvedValueOnce(csrf()).mockResolvedValueOnce(new Response(null, { status: 503 })))
  for (let i = 0; i < 3; i++) expect(await refreshPasswordSession(session, signal)).toBe('reload')
  await expect(refreshPasswordSession(session, signal)).rejects.toThrow('无法刷新会话')
})
