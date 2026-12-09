// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { createApi, RequestError } from '../src/api'
import { createConsoleHost } from '../src/host'

const connector = { id: 'work-orders', display_name: '工单服务' }
const id = '0193a4c2-5d1e-7b3a-9c41-2f6e8d0a7b55'
const usage = { from: '2026-12-01', to: '2026-12-02', items: [
  { connector_id: connector.id, date: '2026-12-02', requests: 14, refused: 2, upstream_errors: 1 },
] }
function apiFor(tenantId: string | null = 'demo') {
  return {
    ...createApi(), session: vi.fn(async () => ({ subject: 'operator', tenantId, kind: 'user', membershipId: tenantId ? 'sample-member' : null })), catalog: vi.fn(async () => ({ upstreams: [], models: [] })),
    openAdminView: vi.fn(async (_expected: unknown, signal: AbortSignal) => ({ signal, verify: async () => {} })),
    tenantConnectors: vi.fn(async () => ({ items: [{ connector, enabled: true, revision: 7, connected_members: 1, status: 'available' as const }] })),
    tenantConnectionUsage: vi.fn(async () => usage),
    memberGrants: vi.fn(async () => ({ items: [{ id, connector_id: connector.id, member: { display_name: '示例成员', membership_id: 'private-id' }, status: 'connected' as const,
      connected_at: '2026-12-02T00:00:00Z', extra_info: '不应展示' }], total: 26 })),
    setConnectorEnabled: vi.fn(async () => ({ enabled: false, revision: 8, revoking: 1 })),
    revokeConnection: vi.fn(async () => ({ upstream_revocation: 'revoked' as const })),
  }
}
beforeEach(() => {
  history.replaceState(null, '', '/admin/?section=connectors')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

it('平台身份没有连接器入口，收藏的直达地址也不读取成员或合计', async () => {
  const api = apiFor(null), host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '你好，operator' })
  expect(screen.queryByRole('link', { name: '连接器' })).toBeNull()
  expect(api.tenantConnectionUsage).not.toHaveBeenCalled()
  expect(api.memberGrants).not.toHaveBeenCalled()
  host.dispose()
})

it('本工作空间按连接器合计；停用先确认；修订冲突重新读，收回只传连接编号', async () => {
  const api = apiFor(), user = userEvent.setup(), host = await createConsoleHost(api)
  api.setConnectorEnabled.mockRejectedValueOnce(new RequestError(409))
  render(<App host={host} api={api} />)
  const grants = await screen.findByRole('table', { name: '成员连接' })
  expect(within(grants).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['成员', '连接器', '状态', '连接时间', '操作'])
  expect(grants.textContent).not.toContain('private-id')
  expect(document.body.textContent).not.toContain('不应展示')
  expect(within(screen.getByRole('table', { name: '按连接器合计的用量' })).getByRole('cell', { name: '14' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '停用 · 工单服务' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toContain('已有的成员连接都会收回')
  await user.keyboard('{Escape}')
  expect(api.setConnectorEnabled).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '停用 · 工单服务' }))
  await user.click(screen.getByRole('button', { name: '确认停用' }))
  await screen.findByRole('alert')
  expect(api.setConnectorEnabled).toHaveBeenCalledWith(connector.id, false, 7, expect.objectContaining({ verify: expect.any(Function) }), expect.any(AbortSignal))
  await waitFor(() => expect(api.tenantConnectors).toHaveBeenCalledTimes(2))
  await user.click(await screen.findByRole('button', { name: '下一页' }))
  await waitFor(() => expect(api.memberGrants).toHaveBeenCalledWith(25, 25, expect.any(AbortSignal)))
  await user.click(await screen.findByRole('button', { name: /收回 ·/ }))
  await user.click(screen.getByRole('button', { name: '确认收回' }))
  await screen.findByText('已收回成员的连接。')
  expect(api.revokeConnection).toHaveBeenCalledWith(id, expect.objectContaining({ verify: expect.any(Function) }), expect.any(AbortSignal))
  host.dispose()
})

it.each([404, 405])('用量接口返回 %s 时保留连接与成员，权限不足时清空', async status => {
  const api = apiFor(), user = userEvent.setup(), host = await createConsoleHost(api)
  api.tenantConnectionUsage.mockRejectedValueOnce(new RequestError(status))
  render(<App host={host} api={api} />)
  await screen.findByText('用量暂不可用。')
  expect(screen.getByRole('table', { name: '成员连接' })).toBeTruthy()
  expect(screen.queryByText('这段时间没有调用记录。')).toBeNull()
  api.tenantConnectionUsage.mockRejectedValueOnce(new RequestError(403))
  await user.click(screen.getByRole('button', { name: '刷新' }))
  await screen.findByRole('alert')
  expect(screen.queryByRole('table')).toBeNull()
  host.dispose()
})

it('读权限不足时不展示设置或成员，后续写权限被收回也清空这些内容', async () => {
  const api = apiFor(), user = userEvent.setup(), host = await createConsoleHost(api)
  api.tenantConnectors.mockRejectedValueOnce(new RequestError(403))
  render(<App host={host} api={api} />)
  await screen.findByRole('alert')
  expect(screen.queryByRole('table')).toBeNull()
  await user.click(screen.getByRole('button', { name: '刷新' }))
  await user.click(await screen.findByRole('button', { name: /收回 ·/ }))
  api.revokeConnection.mockRejectedValueOnce(new RequestError(403))
  await user.click(screen.getByRole('button', { name: '确认收回' }))
  await screen.findByRole('alert')
  expect(screen.queryByText('示例成员')).toBeNull()
  host.dispose()
})

it('网关写入同源、修订号随开关提交、收回没有请求体；读取不接受成员或租户参数', async () => {
  const csrf = crypto.randomUUID(), context = crypto.randomUUID(), calls: { path: string; init: RequestInit }[] = []
  const api = createApi(async (input, init) => {
    const path = String(input); calls.push({ path, init: init ?? {} })
    if (path.endsWith('/session')) return Response.json({ subject: 'person', kind: 'user', tenantId: 'workspace', membershipId: 'member' })
    return Response.json(path.endsWith('/csrf') ? { headerName: 'X-CSRF', token: csrf, connection_context: context } : {})
  })
  const signal = new AbortController().signal
  const view = await api.openAdminView({ subject: 'person', tenantId: 'workspace', membershipId: 'member' }, signal)
  await api.tenantConnectors(signal); await api.tenantConnectionUsage(signal); await api.memberGrants(25, 25, signal)
  await api.setConnectorEnabled(connector.id, true, 0, view, signal); await api.revokeConnection(id, view, signal)
  expect(calls.map(c => c.path)).toEqual(['/auth/session', '/auth/csrf', '/auth/session', '/api/connections/admin/connectors', '/api/connections/admin/usage',
    '/api/connections/admin/grants?offset=25&limit=25', '/auth/session', '/api/connections/admin/connectors/work-orders', '/auth/session', '/api/connections/admin/grants/' + id + ':revoke'])
  expect(JSON.parse(String(calls[7]!.init.body))).toEqual({ enabled: true, expected_revision: 0 })
  expect(calls[9]!.init.body).toBeUndefined()
  for (const call of calls) {
    const headers = new Headers(call.init.headers)
    if (call.init.method === 'PUT' || call.init.method === 'POST') {
      expect(headers.get('X-CSRF') === csrf && headers.get('X-Connection-Context') === context).toBe(true)
    } else expect(headers.has('X-CSRF') || headers.has('X-Connection-Context')).toBe(false)
  }
  for (const call of calls) expect(call.init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: expect.any(AbortSignal) })
  await expect(api.revokeConnection('bad-id', view, signal)).rejects.toThrow()
})

it('旧网关仍可读取连接，缺少上下文时拦下开关与收回', async () => {
  const member = { kind: 'user', subject: 'person', tenantId: 'workspace', membershipId: 'member' }
  const send = vi.fn<typeof fetch>(async input => {
    const path = String(input)
    if (path.endsWith('/session')) return Response.json(member)
    if (path.endsWith('/csrf')) return Response.json({ headerName: 'X-CSRF', token: crypto.randomUUID() })
    return Response.json({ items: [] })
  })
  const api = createApi(send), signal = new AbortController().signal, view = await api.openAdminView(member, signal)
  await expect(api.tenantConnectors(signal)).resolves.toEqual({ items: [] })
  await expect(api.setConnectorEnabled(connector.id, true, 0, view, signal)).rejects.toThrow('连接器会话上下文')
  await expect(api.revokeConnection(id, view, signal)).rejects.toThrow('连接器会话上下文')
  expect(send.mock.calls.some(([, init]) => init?.method === 'POST' || init?.method === 'PUT')).toBe(false)
})

it('同一成员打开的两个视图分别提交签发给各自的防伪令牌和上下文', async () => {
  const member = { kind: 'user', subject: 'person', tenantId: 'workspace', membershipId: 'member' }
  const issued: { token: string; connection_context: string }[] = [], submitted: number[] = []
  const api = createApi(async (input, init) => {
    if (String(input).endsWith('/session')) return Response.json(member)
    if (String(input).endsWith('/csrf')) {
      const pair = { token: crypto.randomUUID(), connection_context: crypto.randomUUID() }
      issued.push(pair)
      return Response.json({ headerName: 'X-CSRF', ...pair })
    }
    const headers = new Headers(init?.headers)
    submitted.push(issued.findIndex(pair => pair.token === headers.get('X-CSRF') && pair.connection_context === headers.get('X-Connection-Context')))
    return Response.json({})
  })
  const signal = new AbortController().signal
  const first = await api.openAdminView(member, signal), second = await api.openAdminView(member, signal)
  await api.setConnectorEnabled(connector.id, true, 0, first, signal)
  await api.revokeConnection(id, second, signal)
  expect(submitted).toEqual([0, 1])
  expect(issued.length).toBe(2)
})

it.each(['停用', '收回'])('另一个标签切换同人工作空间后，%s 的旧确认框不能写入新工作空间', async action => {
  let member = 'A'
  const user = userEvent.setup(), writes: string[] = []
  const api = createApi(async (input, init) => {
    const url = String(input)
    if (url === '/auth/session') return Response.json({ kind: 'user', subject: 'person', membershipId: member, tenantId: member })
    if (url === '/auth/csrf') return Response.json({ headerName: 'X-CSRF', token: crypto.randomUUID(), connection_context: crypto.randomUUID() })
    if (init?.method && init.method !== 'GET') writes.push(url)
    if (url.endsWith('/connectors')) return Response.json({ items: [{ connector: { ...connector, display_name: '服务 ' + member }, enabled: true, revision: 0, connected_members: 1, status: 'available' }] })
    if (url.includes('/grants?')) return Response.json({ total: 1, items: [{ id, member: { display_name: '成员 ' + member }, status: 'connected', connector_id: connector.id, connected_at: '2026-12-02T00:00:00Z' }] })
    return Response.json(usage)
  })
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await user.click(await screen.findByRole('button', { name: action === '停用' ? '停用 · 服务 A' : '收回 · 成员 A · 服务 A' }))
  member = 'B'
  await user.click(screen.getByRole('button', { name: '确认' + action }))
  await screen.findByRole('button', { name: '停用 · 服务 B' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toEqual([])
  host.dispose()
})
