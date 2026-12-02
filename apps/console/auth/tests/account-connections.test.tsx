import { screen, waitFor, within } from '@testing-library/react'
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
  expect(api.beginConnection).toHaveBeenCalledWith(connector.id, expect.any(AbortSignal))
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
  expect(api.disconnectConnection).toHaveBeenCalledWith(connector.id, expect.any(AbortSignal))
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
  const send = vi.fn<typeof fetch>(async () => Response.json({}))
  const api = createIdentityApi({ fetch: send })
  await expect(api.beginConnection('..', signal)).rejects.toThrow()
  expect(() => api.connectionFlow('../', signal)).toThrow()
  expect(send).not.toHaveBeenCalled()
})

it('账号读写按契约使用同源会话，请求体和防伪头只给对应接口', async () => {
  const csrf = crypto.randomUUID()
  const calls: { path: string; init: RequestInit }[] = []
  const api = createIdentityApi({ fetch: async (input, init) => {
    const name = String(input)
    calls.push({ path: name, init: init ?? {} })
    if (name.endsWith('/csrf')) return Response.json({ header: 'X-CSRF', token: csrf })
    if (name.endsWith('/begin')) return Response.json({ redirect_uri: 'https://oauth.example.test/authorize' })
    if (name.endsWith(':disconnect')) return Response.json({ upstream_revocation: 'revoked' })
    return Response.json({ items: [] })
  } })
  await api.myConnections(signal)
  await api.myConnectionUsage(signal)
  await api.connectionFlow('flow-1', signal)
  await api.beginConnection(connector.id, signal)
  await api.disconnectConnection(connector.id, signal)
  expect(calls.map(c => c.path)).toEqual(['/api/identity/connections', '/api/identity/connections/usage', '/api/identity/connection-flows/flow-1', '/api/identity/csrf',
    '/api/identity/connections/work-orders/begin', '/api/identity/csrf', '/api/identity/connections/work-orders:disconnect'])
  for (const call of calls) expect(call.init).toMatchObject({ credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal })
  for (const i of [4, 6]) expect(new Headers(calls[i]!.init.headers).get('X-CSRF') === csrf).toBe(true)
  expect(JSON.parse(String(calls[4]!.init.body))).toEqual({ return_url: path })
  expect(calls[6]!.init.body).toBeUndefined()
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
