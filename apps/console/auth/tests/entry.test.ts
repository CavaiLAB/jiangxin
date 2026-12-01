import { describe, expect, it } from 'vitest'
import { loginPageUrl, matchRoute, parseAuthorizeEntry, parseFlowId, validateReturnUrl, validateUpstreamUrl, type AuthorizeUrl } from '../src/lib/entry.ts'

const origin = 'https://id.example.test'
const authorize = '/connect/authorize?client_id=jx-shell&response_type=code&redirect_uri=https%3A%2F%2Fapp.example.test%2Fauth%2Fcallback&state=s1&code_challenge=c1&code_challenge_method=S256&scope=openid'

describe('入口参数：授权请求', () => {
  it('同源、/connect/authorize、带一个合法 client_id 的才收，返回规范化的相对地址和 client_id', () => {
    const entry = parseAuthorizeEntry(`?ReturnUrl=${encodeURIComponent(authorize)}`, origin)
    expect(entry).toEqual({ returnUrl: authorize, clientId: 'jx-shell' })
  })

  it('选择页的 return_url 也认', () => {
    expect(parseAuthorizeEntry(`?return_url=${encodeURIComponent(authorize)}`, origin)?.clientId).toBe('jx-shell')
  })

  it.each([
    ['没有参数', ''],
    ['空值', '?ReturnUrl='],
    ['跨源的绝对地址', `?ReturnUrl=${encodeURIComponent('https://evil.example/connect/authorize?client_id=x')}`],
    ['协议相对地址', `?ReturnUrl=${encodeURIComponent('//evil.example/connect/authorize?client_id=x')}`],
    ['不是授权端点', `?ReturnUrl=${encodeURIComponent('/somewhere?client_id=jx-shell')}`],
    ['授权端点带令牌参数', `?ReturnUrl=${encodeURIComponent('/connect/authorize?access_token=x&client_id=jx-shell')}`],
    ['授权端点带 token 参数', `?ReturnUrl=${encodeURIComponent('/connect/authorize?client_id=jx-shell&token=x')}`],
    ['没有 client_id', `?ReturnUrl=${encodeURIComponent('/connect/authorize?response_type=code')}`],
    ['两个 client_id', `?ReturnUrl=${encodeURIComponent('/connect/authorize?client_id=a&client_id=b')}`],
    ['client_id 有非法字符', `?ReturnUrl=${encodeURIComponent('/connect/authorize?client_id=a%20b')}`],
    ['带片段', `?ReturnUrl=${encodeURIComponent('/connect/authorize?client_id=jx-shell#x')}`],
    ['反斜杠', `?ReturnUrl=${encodeURIComponent('/\\evil.example/connect/authorize?client_id=x')}`],
    ['javascript 伪协议', `?ReturnUrl=${encodeURIComponent('javascript:alert(1)')}`],
    ['同名参数两次', `?ReturnUrl=${encodeURIComponent(authorize)}&ReturnUrl=${encodeURIComponent(authorize)}`],
    ['两种写法各一个', `?ReturnUrl=${encodeURIComponent(authorize)}&return_url=${encodeURIComponent(authorize)}`],
  ])('无效：%s', (_name, search) => {
    expect(parseAuthorizeEntry(search, origin)).toBeNull()
  })

  it('路径里的点段落按规范化以后的路径判断', () => {
    expect(validateReturnUrl('/connect/x/../authorize?client_id=jx-shell', origin)?.returnUrl).toBe('/connect/authorize?client_id=jx-shell')
    expect(validateReturnUrl('/connect/authorize/../other?client_id=jx-shell', origin)).toBeNull()
  })

  it('回登录页的地址带着编码过的授权请求', () => {
    expect(loginPageUrl(authorize as AuthorizeUrl)).toBe(`/login?ReturnUrl=${encodeURIComponent(authorize)}`)
  })
})

describe('上游身份源地址', () => {
  it('http 与 https 的绝对地址收', () => {
    expect(validateUpstreamUrl('https://sso.example.test/auth?client_id=x&state=y')).toBe('https://sso.example.test/auth?client_id=x&state=y')
    expect(validateUpstreamUrl('http://127.0.0.1:5556/dex/auth?state=y')).toBe('http://127.0.0.1:5556/dex/auth?state=y')
  })

  it.each([
    ['相对地址', '/dex/auth'],
    ['javascript 伪协议', 'javascript:alert(1)'],
    ['data 地址', 'data:text/html,hi'],
    ['带账号口令', 'https://user:pass@sso.example.test/'],
    ['带令牌参数', 'https://sso.example.test/cb?id_token=x'],
    ['不是字符串', 42],
  ])('不收：%s', (_name, value) => {
    expect(validateUpstreamUrl(value)).toBeNull()
  })
})

describe('落点', () => {
  it.each([
    ['/login', { page: 'login' }],
    ['/login/', { page: 'login' }],
    ['/login/select-tenant', { page: 'select-tenant' }],
    ['/login/consent', { page: 'consent' }],
    ['/login/consent/', { page: 'consent' }],
    ['/login/consent/extra', { page: 'invalid' }],
    ['/login/connector/dex', { page: 'connector', connectorId: 'dex' }],
    ['/login/connector/dex/', { page: 'connector', connectorId: 'dex' }],
    ['/login/other', { page: 'invalid' }],
    ['/login/connector/', { page: 'invalid' }],
    ['/login/connector/a/b', { page: 'invalid' }],
    ['/login/connector/dex%2Fevil', { page: 'invalid' }],
    ['/login/connector/%E0%A4%A', { page: 'invalid' }],
    ['/', { page: 'invalid' }],
  ])('%s', (pathname, route) => {
    expect(matchRoute(pathname)).toEqual(route)
  })

  it('flow 参数只能有一个、只含安全字符', () => {
    expect(parseFlowId('?flow=0b9f6e2a-6a3b-4f0e-9d7e-1d2c3b4a5f60')).toBe('0b9f6e2a-6a3b-4f0e-9d7e-1d2c3b4a5f60')
    expect(parseFlowId('')).toBeNull()
    expect(parseFlowId('?flow=a&flow=b')).toBeNull()
    expect(parseFlowId('?flow=%3Cscript%3E')).toBeNull()
    // 确认页的流程编号是 base64url 的随机串，和授权请求放在同一个查询串里。
    expect(parseFlowId('?flow=q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk&return_url=%2Fconnect%2Fauthorize%3Fclient_id%3Djx-shell')).toBe('q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk')
  })
})
