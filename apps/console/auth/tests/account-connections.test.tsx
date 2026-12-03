import { act, screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createIdentityApi } from '../src/lib/api.ts'
import { ACCOUNT_CONNECTIONS_PATH as path, validateConnectionUrl, type UpstreamUrl } from '../src/lib/entry.ts'
import { fakeApi, apiError } from './fake-identity.ts'
import { renderAt, spyNavigation } from './render.tsx'

const connector = { id: 'work-orders', display_name: '工单服务' }
const signal = new AbortController().signal
const usage = { from: '2026-12-01', to: '2026-12-02', items: [
  { date: '2026-12-01', connector_id: connector.id, requests: 3, refused: 1, upstream_errors: 0 },
  { date: '2026-12-02', connector_id: connector.id, requests: 5, refused: 1, upstream_errors: 1 },
] }

it('账号工作台显示本人连接和计数，连接经核准的地址离开', async () => {
  const nav = spyNavigation()
  const api = fakeApi({
    myConnections: async () => ({ items: [{ connector, status: 'not_connected' }] }),
    myConnectionUsage: async () => usage,
    beginConnection: async () => 'https://example.test/authorize' as UpstreamUrl,
  })
  const { user } = renderAt(path, api)
  const heading = await screen.findByRole('heading', { name: '我的连接' })
  expect(document.activeElement).toBe(heading)
  expect(within(await screen.findByRole('table', { name: '我的用量' })).getByRole('cell', { name: '8' })).toBeTruthy()
  await user.tab()
  await user.keyboard('{Enter}')
  expect(nav.assign).toHaveBeenCalledWith('https://example.test/authorize')
  expect(api.beginConnection).toHaveBeenCalledWith(connector.id, expect.objectContaining({ verify: expect.any(Function) }), expect.any(AbortSignal))
})

it.each([404, 405])('用量接口返回 %s 时仍能查看和连接，不把缺失显示成零用量', async status => {
  renderAt(path, fakeApi({ myConnections: async () => ({ items: [{ connector, status: 'not_connected' }] }),
    myConnectionUsage: async () => { throw apiError(status, null) } }))
  await screen.findByText('用量暂不可用。')
  expect(screen.getByRole('button', { name: '连接 · 工单服务' })).toBeTruthy()
  expect(screen.queryByText('这段时间没有调用记录。')).toBeNull()
})

it('授权返回后读一次结果，断开前可取消，对方未撤销时提示去其设置撤销', async () => {
  const api = fakeApi({
    connectionFlow: async () => ({ status: 'completed', connector }),
    myConnections: async () => ({ items: [{ connector, status: 'reauth_required', connected_at: '2026-12-01T00:00:00Z', scopes: ['read'] }] }),
    disconnectConnection: async () => ({ upstream_revocation: 'unsupported' }),
  })
  const { user } = renderAt(path + '?flow=this-browser', api)
  await screen.findByText(/连接成功/)
  expect(api.connectionFlow).toHaveBeenCalledWith('this-browser', expect.any(AbortSignal))
  const trigger = await screen.findByRole('button', { name: '断开 · 工单服务' })
  await user.click(trigger)
  await user.click(screen.getByRole('button', { name: '取消' }))
  expect(document.activeElement).toBe(trigger)
  expect(api.disconnectConnection).not.toHaveBeenCalled()
  await user.click(trigger)
  await user.click(screen.getByRole('button', { name: '确认断开' }))
  await screen.findByText(/请到对方服务的授权设置里撤销访问/)
  expect(api.disconnectConnection).toHaveBeenCalledWith(connector.id, expect.objectContaining({ verify: expect.any(Function) }), expect.any(AbortSignal))
})

it('拒绝、范围不足分别给行动指引，不显示服务端说明、地址查询串或额外的属性', async () => {
  const api = fakeApi({
    connectionFlow: async () => ({ status: 'failed', connector, error: { code: 'CONNECTION_DENIED', detail: '不应展示的原文' }, return_url: 'https://untrusted.example/' }),
  })
  const nav = spyNavigation()
  renderAt(path + '?flow=known&reason=insufficient_scope', api)
  expect((await screen.findByRole('alert')).textContent).toContain('对方拒绝或取消')
  expect(screen.getByRole('note').textContent).toContain('调整连接器的授权范围')
  expect(document.body.textContent).not.toContain('不应展示的原文')
  expect(nav.assign).not.toHaveBeenCalled()
})

it('未登录时不展示缓存的数据，重复流程编号不发请求', async () => {
  const api = fakeApi({ myConnections: async () => { throw apiError(401, 'UNAUTHENTICATED') } })
  const first = renderAt(path, api)
  await screen.findByText(/账号会话已过期/)
  first.unmount()
  renderAt(path + '?flow=a&flow=b', api)
  await screen.findByTestId('identity-invalid-entry')
  expect(api.connectionFlow).not.toHaveBeenCalled()
})

it('本人和管理员都不用在用户提供的地址上重放账号请求', async () => {
  expect(validateConnectionUrl('https://oauth.example.test/authorize')).toBeTruthy()
  expect(validateConnectionUrl('http://oauth.example.test/authorize')).toBeNull()
  expect(validateConnectionUrl('https://oauth.example.test/#private')).toBeNull()
  expect(validateConnectionUrl('https://oauth.example.test/?access_token=')).toBeNull()
  for (const key of ['code', 'client_secret', 'code_verifier', 'client_assertion']) expect(validateConnectionUrl('https://oauth.example.test/?' + key + '=')).toBeNull()
  expect(validateConnectionUrl('https://oauth.example.test/?state=sample&code_challenge=sample')).toBeTruthy()
  const send = vi.fn<typeof fetch>(async () => Response.json({}))
  const api = createIdentityApi({ fetch: send })
  await expect(api.beginConnection('..', { signal, verify: async () => {} }, signal)).rejects.toThrow()
  expect(() => api.connectionFlow('../', signal)).toThrow()
  expect(send).not.toHaveBeenCalled()
})

it('账号读写按契约使用同源会话，请求体和防伪头只给对应接口', async () => {
  const csrf = crypto.randomUUID(), context = crypto.randomUUID()
  const calls: { path: string; init: RequestInit }[] = []
  const api = createIdentityApi({ fetch: async (input, init) => {
    const name = String(input)
    calls.push({ path: name, init: init ?? {} })
    if (name.endsWith('/me')) return Response.json({ person_id: 'person', tenant_id: 'workspace', membership_id: 'member', identity_revision: 1 })
    if (name.endsWith('/csrf')) return Response.json({ header: 'X-CSRF', token: csrf, connection_context: context })
    if (name.endsWith('/begin')) return Response.json({ redirect_uri: 'https://oauth.example.test/authorize' })
    if (name.endsWith(':disconnect')) return Response.json({ upstream_revocation: 'revoked' })
    return Response.json({ items: [] })
  } })
  const view = await api.openAccountView(signal)
  await api.myConnections(signal)
  await api.myConnectionUsage(signal)
  await api.connectionFlow('flow-1', signal)
  await api.beginConnection(connector.id, view, signal)
  await api.disconnectConnection(connector.id, view, signal)
  expect(calls.map(c => c.path)).toEqual(['/api/identity/me', '/api/identity/csrf', '/api/identity/me', '/api/identity/connections', '/api/identity/connections/usage',
    '/api/identity/connection-flows/flow-1', '/api/identity/me', '/api/identity/connections/work-orders/begin', '/api/identity/me', '/api/identity/me', '/api/identity/connections/work-orders:disconnect'])
  for (const call of calls) expect(call.init).toMatchObject({ credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal: expect.any(AbortSignal) })
  for (const call of calls) {
    const headers = new Headers(call.init.headers)
    if (call.init.method === 'POST') {
      expect(headers.get('X-CSRF') === csrf && headers.get('X-Connection-Context') === context).toBe(true)
    } else expect(headers.has('X-CSRF') || headers.has('X-Connection-Context')).toBe(false)
  }
  expect(JSON.parse(String(calls[7]!.init.body))).toEqual({ return_url: path })
  expect(calls[10]!.init.body).toBeUndefined()
})

it('旧身份服务仍可读取连接，缺少上下文时拦下授权与断开', async () => {
  const send = vi.fn<typeof fetch>(async input => {
    const url = String(input)
    if (url.endsWith('/me')) return Response.json({ person_id: 'person', tenant_id: 'workspace', membership_id: 'member' })
    if (url.endsWith('/csrf')) return Response.json({ header: 'X-CSRF', token: crypto.randomUUID() })
    return Response.json({ items: [] })
  })
  const api = createIdentityApi({ fetch: send }), view = await api.openAccountView(signal)
  await expect(api.myConnections(signal)).resolves.toEqual({ items: [] })
  await expect(api.beginConnection(connector.id, view, signal)).rejects.toThrow('连接器会话上下文')
  await expect(api.disconnectConnection(connector.id, view, signal)).rejects.toThrow('连接器会话上下文')
  expect(send.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
})

it('等待的流程在卸载时停止，服务暂时不可用时给出重试', async () => {
  const api = fakeApi({ connectionFlow: async () => ({ status: 'pending', connector }), myConnectionUsage: async () => { throw Error('hidden') } })
  const { unmount, user } = renderAt(path + '?flow=wait', api)
  await screen.findByRole('alert')
  await user.click(screen.getByRole('button', { name: '重试' }))
  await waitFor(() => expect(api.myConnectionUsage).toHaveBeenCalledTimes(2))
  unmount()
  expect(api.connectionFlow.mock.calls[0]![1].aborted).toBe(true)
})

function switchingAccount() {
  let member = 'A'
  let pendingBegin: (() => Promise<Response>) | undefined
  const writes: string[] = []
  const api = createIdentityApi({ fetch: async (input, init) => {
    const url = String(input)
    if (url.endsWith('/me')) return Response.json({ person_id: 'person', membership_id: member, tenant_id: member, identity_revision: 1 })
    if (url.endsWith('/csrf')) return Response.json({ header: 'X-CSRF', token: crypto.randomUUID(), connection_context: crypto.randomUUID() })
    if (url.endsWith('/usage')) return Response.json(usage)
    if (url.endsWith('/connections')) return Response.json({ items: [{ connector: { ...connector, display_name: '服务 ' + member }, status: 'connected', scopes: ['read'] }] })
    if (init?.method === 'POST') { writes.push(url); if (pendingBegin) return pendingBegin() }
    return Response.json({ upstream_revocation: 'revoked' })
  } })
  return { api, writes, switch: () => { member = 'B' }, delay: (fn: () => Promise<Response>) => { pendingBegin = fn } }
}

it.each(['begin', 'disconnect'])('账号切换后旧页面的 %s 操作取消并重新读取当前成员', async action => {
  const host = switchingAccount(), nav = spyNavigation()
  const { user } = renderAt(path, host.api)
  const command = await screen.findByRole('button', { name: (action === 'begin' ? '重新授权' : '断开') + ' · 服务 A' })
  if (action === 'disconnect') await user.click(command)
  host.switch()
  await user.click(action === 'disconnect' ? screen.getByRole('button', { name: '确认断开' }) : command)
  await screen.findByRole('heading', { name: '服务 B' })
  expect(host.writes).toEqual([])
  expect(screen.queryByRole('button', { name: '确认断开' })).toBeNull()
  expect(nav.assign).not.toHaveBeenCalled()
})

it('挂起时清除旧视图，迟到的授权发起响应不能跳转', async () => {
  const host = switchingAccount(), nav = spyNavigation()
  let resolve!: (reply: Response) => void
  host.delay(() => new Promise(res => { resolve = res }))
  const { user } = renderAt(path, host.api)
  await user.click(await screen.findByRole('button', { name: '重新授权 · 服务 A' }))
  await waitFor(() => expect(host.writes).toHaveLength(1))
  act(() => window.dispatchEvent(new Event('pagehide')))
  expect(screen.queryByRole('heading', { name: '服务 A' })).toBeNull()
  host.switch()
  act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await screen.findByRole('heading', { name: '服务 B' })
  await act(async () => resolve(Response.json({ redirect_uri: 'https://example.test/authorize' })))
  expect(nav.assign).not.toHaveBeenCalled()
})

it('核身份与处理写之间切换同人工作空间时，服务端可按照原视图的上下文拒绝', async () => {
  const workspace: { tenant: 'A' | 'B' } = { tenant: 'A' }
  const csrf = crypto.randomUUID(), contexts = { A: crypto.randomUUID(), B: crypto.randomUUID() }
  let armChange = false, usedOriginal = false, changed = false
  const api = createIdentityApi({ fetch: async (input, init) => {
    const url = String(input)
    if (url.endsWith('/me')) {
      const tenant = workspace.tenant
      if (armChange) workspace.tenant = 'B'
      return Response.json({ person_id: 'p', tenant_id: tenant, membership_id: tenant })
    }
    if (url.endsWith('/csrf')) return Response.json({ header: 'X-CSRF', token: csrf, connection_context: contexts[workspace.tenant] })
    const headers = new Headers(init?.headers)
    usedOriginal = headers.get('X-CSRF') === csrf && headers.get('X-Connection-Context') === contexts.A
    changed = headers.get('X-CSRF') === csrf && headers.get('X-Connection-Context') === contexts[workspace.tenant]
    return changed ? Response.json({ upstream_revocation: 'revoked' }) : Response.json({ status: 400, code: 'INPUT_INVALID' }, { status: 400 })
  } })
  const view = await api.openAccountView(signal)
  armChange = true
  await expect(api.disconnectConnection(connector.id, view, signal)).rejects.toMatchObject({ status: 400 })
  expect(usedOriginal).toBe(true)
  expect(changed).toBe(false)
})
