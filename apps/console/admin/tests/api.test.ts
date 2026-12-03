import { describe, expect, it, vi } from 'vitest'
import { createApi, loginUrl, RequestError, type UpstreamInput } from '../src/api'

const input: UpstreamInput = { id: 'lab', label: '测试', provider: 'openai-compatible', baseUrl: 'https://models.example.com/v1', credentialRef: null, revision: 0 }
describe('管理端网关契约', () => {
  it('写请求先取会话的防伪头，并携带独立的幂等键', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ headerName: 'X-Request-CSRF', token: 'test-token', connection_context: crypto.randomUUID() })).mockResolvedValueOnce(new Response(null, { status: 204 }))
    await createApi(send).saveUpstream(input)
    expect(send.mock.calls[0]?.[0]).toBe('/auth/csrf')
    expect(send.mock.calls[1]?.[0]).toBe('/api/model-gateway/upstreams')
    expect(send.mock.calls[1]?.[1]).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store', headers: { 'X-Request-CSRF': 'test-token', 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) } })
    expect(new Headers(send.mock.calls[1]?.[1]?.headers).has('X-Connection-Context')).toBe(false)
    expect(loginUrl).toContain('returnTo=%2Fadmin%2F')
  })
  it('未认证与没有管理权限分别呈现', async () => {
    for (const status of [401, 403]) {
      const api = createApi(vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status })))
      await expect(api.session()).rejects.toMatchObject(new RequestError(status))
    }
  })
})

describe('登录方式的设置', () => {
  const input = {
    revision: 3,
    methods: (['wechat', 'sms', 'email', 'sso', 'password'] as const).map(id => ({ id, web: true, desktop: id !== 'password' })),
    sso: { defaultDomain: 'demo', domainSuffix: '.example.com', searchEnabled: false },
    terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: null },
  }
  it('读与整份写回都走集成中心的运营接口，写的时候带防伪头', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...input, revision: 0 }))
      .mockResolvedValueOnce(Response.json({ headerName: 'X-CSRF', token: 'test' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const api = createApi(send)
    expect((await api.loginMethods()).revision).toBe(0)
    await api.saveLoginMethods(input)
    expect(send.mock.calls.map(call => String(call[0]))).toEqual(['/api/integrations/login-methods', '/auth/csrf', '/api/integrations/login-methods'])
    expect(send.mock.calls[2]?.[1]).toMatchObject({ method: 'PUT', headers: { 'X-CSRF': 'test' }, body: JSON.stringify(input) })
  })
  it('修订号对不上时带着字段位置报错', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ headerName: 'X-CSRF', token: 'test' }))
      .mockResolvedValueOnce(Response.json({ code: 'CONFLICT', pointer: '#/revision' }, { status: 409 }))
    await expect(createApi(send).saveLoginMethods(input)).rejects.toMatchObject(new RequestError(409, '#/revision'))
  })
})

describe('退出登录', () => {
  // 按路径答复的假网关。config 是 /app-config.json 的答复，缺省 404（站点没有这个文件）；logout 是 POST /auth/logout 的状态码，缺省 204。
  function gateway(options: { config?: () => Response; logout?: number } = {}) {
    return vi.fn<typeof fetch>(async input => {
      const path = String(input)
      if (path === '/app-config.json') return options.config?.() ?? new Response('Not Found', { status: 404 })
      if (path === '/auth/csrf') return Response.json({ headerName: 'X-CSRF', token: 'test' })
      if (path === '/auth/logout') return options.logout ? Response.json({ code: 'BAD_GATEWAY' }, { status: options.logout }) : new Response(null, { status: 204 })
      throw new Error('没有预期的请求：' + path)
    })
  }
  const paths = (send: ReturnType<typeof gateway>) => send.mock.calls.map(call => String(call[0]))

  it('一次 POST /auth/logout 完成，落到已退出的页面；站点没有 app-config.json、内容不是 JSON 或没有配结束会话地址都一样', async () => {
    const configs: ((() => Response) | undefined)[] = [
      undefined,
      () => new Response('<!doctype html><title>管理端</title>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
      () => Response.json({}),
      () => Response.json({ endSessionPath: null }),
    ]
    for (const config of configs) {
      const send = gateway({ config })
      expect(await createApi(send).logout()).toBe('/admin/?signed-out')
      // 网关的退出接口连身份服务里的那次登录一起结束，页面不用再去别的地址。
      expect(paths(send).filter(path => path !== '/app-config.json')).toEqual(['/auth/csrf', '/auth/logout'])
      expect(send.mock.calls.at(-1)?.[1]).toMatchObject({ method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF': 'test' } })
    }
  })
  it('网关没能结束身份服务里的登录时报错，不当作已经退出', async () => {
    // 身份服务连不上时网关回 502、会话保留：这里抛错，页面提示重试。
    await expect(createApi(gateway({ logout: 502 })).logout()).rejects.toMatchObject(new RequestError(502))
  })
  it('过渡：站点配了 endSessionPath 时退出后进入它；不是同源路径的值不执行退出', async () => {
    const send = gateway({ config: () => Response.json({ endSessionPath: '/auth/end-session' }) })
    expect(await createApi(send).logout()).toBe('/auth/end-session')
    expect(paths(send)).toEqual(['/app-config.json', '/auth/csrf', '/auth/logout'])
    for (const value of ['//evil.example/x', 'https://evil.example/x', '/a/../b', '/a?next=1', 42, '']) {
      const rejected = gateway({ config: () => Response.json({ endSessionPath: value }) })
      await expect(createApi(rejected).logout()).rejects.toThrow('invalid end-session path')
      expect(paths(rejected)).toEqual(['/app-config.json'])
    }
  })
})
