import { describe, expect, it, vi } from 'vitest'
import { createApi, loginUrl, RequestError, type UpstreamInput } from '../src/api'

const input: UpstreamInput = { id: 'lab', label: '测试', provider: 'openai-compatible', baseUrl: 'https://models.example.com/v1', credentialRef: null, revision: 0 }
describe('管理端网关契约', () => {
  it('写请求先取会话的防伪头，并携带独立的幂等键', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ headerName: 'X-Request-CSRF', token: 'test-token' })).mockResolvedValueOnce(new Response(null, { status: 204 }))
    await createApi(send).saveUpstream(input)
    expect(send.mock.calls[0]?.[0]).toBe('/auth/csrf')
    expect(send.mock.calls[1]?.[0]).toBe('/api/model-gateway/upstreams')
    expect(send.mock.calls[1]?.[1]).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store', headers: { 'X-Request-CSRF': 'test-token', 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) } })
    expect(loginUrl).toContain('returnTo=%2Fadmin%2F')
  })
  it('未认证与没有管理权限分别呈现', async () => {
    for (const status of [401, 403]) {
      const api = createApi(vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status })))
      await expect(api.session()).rejects.toMatchObject(new RequestError(status))
    }
  })
  it('退出先清除网关会话，再进入同源身份登出路径', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ endSessionPath: '/auth/end-session' })).mockResolvedValueOnce(Response.json({ headerName: 'X-CSRF', token: 'test' })).mockResolvedValueOnce(new Response(null, { status: 204 }))
    expect(await createApi(send).logout()).toBe('/auth/end-session')
    expect(send.mock.calls.map(call => call[0])).toEqual(['/app-config.json', '/auth/csrf', '/auth/logout'])
  })
})
