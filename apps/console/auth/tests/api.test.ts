import { describe, expect, it, vi } from 'vitest'
import { createIdentityApi, IdentityApiError, IdentityNetworkError, LoginTicket, parseLoginDirectory, parsePasswordRule, parseRetryAfter } from '../src/lib/api.ts'

interface Call { url: string; init: RequestInit }

/** 假的 fetch：按顺序回放准备好的响应，记下每次请求。 */
function scripted(...responses: Response[]) {
  const calls: Call[] = []
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    const next = responses.shift()
    if (!next) throw new Error(`没有准备第 ${calls.length} 个响应`)
    return next
  })
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls }
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
const problem = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ type: 'https://kun.dev/problems/protocol/X', title: 't', message: 'm', trace_id: '0'.repeat(32), status, ...body }), { status, headers: { 'Content-Type': 'application/problem+json', ...headers } })
const csrf = (header = 'X-Jx-Probe-Header', token = 'anti-forgery-token') => json(200, { header, token, connection_context: crypto.randomUUID() })

describe('POST 前先取防伪令牌，头名取响应里的', () => {
  it('登录：先 GET /csrf，再带着它给的头名 POST，请求体只有规定的字段', async () => {
    const { fetch, calls } = scripted(csrf('RequestVerificationToken', 'tok-1'), json(200, { status: 'authenticated', tenant_id: 't', membership_id: 'm', platform: false }))
    const api = createIdentityApi({ fetch })
    await expect(api.login({ clientId: 'jx-shell', identifier: 'demo', password: 'pw' })).resolves.toEqual({ kind: 'authenticated' })
    expect(calls.map(call => `${call.init.method} ${call.url}`)).toEqual(['GET /api/identity/csrf', 'POST /api/identity/login'])
    const post = calls[1]!.init
    expect(post.headers).toMatchObject({ RequestVerificationToken: 'tok-1', 'Content-Type': 'application/json', Accept: 'application/json' })
    expect(new Headers(post.headers).has('X-Connection-Context')).toBe(false)
    expect(JSON.parse(String(post.body))).toEqual({ client_id: 'jx-shell', identifier: 'demo', password: 'pw', tenant_id: null })
    for (const call of calls) expect(call.init).toMatchObject({ credentials: 'same-origin', redirect: 'error', cache: 'no-store' })
  })

  it('每个 POST 都重新取一次防伪令牌', async () => {
    const { fetch, calls } = scripted(
      csrf('H1', 'a'), json(200, { status: 'selection_required', ticket: 'tk', expires_at: '2026-11-27T10:05:00Z', choices: [{ membership_id: 'm1', tenant_id: 't1', tenant_code: 'acme', tenant_name: '甲方科技', display_name: '演示用户', platform: false, tenant_admin: true }] }),
      csrf('H2', 'b'), json(200, { status: 'authenticated', platform: false }),
    )
    const api = createIdentityApi({ fetch })
    const first = await api.login({ clientId: 'c', identifier: 'u', password: 'p' })
    if (first.kind !== 'select') throw new Error('应当要选择')
    await api.select({ ticket: first.ticket, membershipId: first.choices[0]!.membershipId })
    expect(calls.map(call => call.url)).toEqual(['/api/identity/csrf', '/api/identity/login', '/api/identity/csrf', '/api/identity/login/select'])
    expect(calls[3]!.init.headers).toMatchObject({ H2: 'b' })
    expect(JSON.parse(String(calls[3]!.init.body))).toEqual({ ticket: 'tk', membership_id: 'm1' })
  })

  it('防伪令牌的头名不像个头名就不发', async () => {
    const { fetch } = scripted(json(200, { header: 'bad header\r\nx', token: 't' }))
    await expect(createIdentityApi({ fetch }).beginSwitch()).rejects.toBeInstanceOf(IdentityNetworkError)
  })
})

describe('三种登录结果', () => {
  it('要选工作空间：票据进 LoginTicket，平台身份的 membership_id 是 null', async () => {
    const { fetch } = scripted(csrf(), json(200, {
      status: 'selection_required', ticket: 'secret-ticket', expires_at: '2026-11-27T10:05:00Z',
      choices: [
        { tenant_code: null, display_name: '平台运营', platform: true, tenant_admin: false },
        { membership_id: 'm2', tenant_id: 't2', tenant_code: 'beta', tenant_name: '乙方贸易', display_name: '演示用户（乙方）', platform: false, tenant_admin: false },
      ],
    }))
    const outcome = await createIdentityApi({ fetch }).login({ clientId: 'c', identifier: 'u', password: 'p' })
    expect(outcome.kind).toBe('select')
    if (outcome.kind !== 'select') return
    expect(outcome.choices.map(choice => [choice.key, choice.membershipId, choice.platform])).toEqual([['platform', null, true], ['member:m2', 'm2', false]])
    expect(outcome.ticket.expiresAt?.toISOString()).toBe('2026-11-27T10:05:00.000Z')
    // 票据不会被序列化或打印出来。
    expect(JSON.stringify(outcome)).not.toContain('secret-ticket')
    expect(String(outcome.ticket)).toBe('[ticket]')
  })

  it('要强制改密', async () => {
    const { fetch, calls } = scripted(csrf(), json(200, { status: 'password_change_required', ticket: 'pt', expires_at: '2026-11-27T10:05:00Z' }), csrf(), json(200, { status: 'authenticated' }))
    const api = createIdentityApi({ fetch })
    const outcome = await api.login({ clientId: 'c', identifier: 'u', password: 'p' })
    expect(outcome.kind).toBe('change-password')
    if (outcome.kind !== 'change-password') return
    await expect(api.changePassword({ ticket: outcome.ticket, newPassword: 'n3w' })).resolves.toEqual({ kind: 'authenticated' })
    expect(JSON.parse(String(calls[3]!.init.body))).toEqual({ ticket: 'pt', new_password: 'n3w' })
  })

  it('认不出的状态、没有可选身份都当作响应不对', async () => {
    const odd = scripted(csrf(), json(200, { status: 'something_else' }))
    await expect(createIdentityApi({ fetch: odd.fetch }).login({ clientId: 'c', identifier: 'u', password: 'p' })).rejects.toBeInstanceOf(IdentityNetworkError)
    const empty = scripted(csrf(), json(200, { status: 'selection_required', ticket: 't', choices: [] }))
    await expect(createIdentityApi({ fetch: empty.fetch }).login({ clientId: 'c', identifier: 'u', password: 'p' })).rejects.toBeInstanceOf(IdentityNetworkError)
  })

  it('切换：请求体是空对象', async () => {
    const { fetch, calls } = scripted(csrf(), json(200, { status: 'selection_required', ticket: 't', choices: [{ membership_id: 'm', display_name: 'x', platform: false, tenant_admin: false }] }))
    await createIdentityApi({ fetch }).beginSwitch()
    expect(calls[1]!.url).toBe('/api/identity/session/switch')
    expect(calls[1]!.init.body).toBe('{}')
  })
})

describe('错误', () => {
  it('结构化错误：错误码、位置、Retry-After', async () => {
    const { fetch } = scripted(csrf(), problem(423, { code: 'ACCOUNT_LOCKED' }, { 'Retry-After': '900' }))
    const error = await createIdentityApi({ fetch }).login({ clientId: 'c', identifier: 'u', password: 'p' }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IdentityApiError)
    expect(error).toMatchObject({ status: 423, code: 'ACCOUNT_LOCKED', retryAfterSeconds: 900 })
  })

  it('字段错误的位置取 errors[0].pointer', async () => {
    const { fetch } = scripted(csrf(), problem(400, { code: 'INPUT_INVALID', pointer: '#/client_id', errors: [{ code: 'VALUE_NOT_ALLOWED', message: 'x', pointer: '#/client_id' }] }))
    await expect(createIdentityApi({ fetch }).login({ clientId: 'c', identifier: 'u', password: 'p' })).rejects.toMatchObject({ code: 'INPUT_INVALID', pointer: '#/client_id' })
  })

  it('密码策略：规则记号认得出就带上', async () => {
    const { fetch } = scripted(csrf(), problem(422, { code: 'PASSWORD_POLICY_VIOLATION', message: '新密码不符合密码策略：minLength=12。' }))
    await expect(createIdentityApi({ fetch }).changePassword({ ticket: new LoginTicket('t', null), newPassword: 'short' })).rejects.toMatchObject({ passwordRule: { kind: 'min-length', value: 12 } })
  })

  it('不是结构化错误时只有状态码；状态码和体里的对不上也不当结构化错误', async () => {
    const plain = scripted(new Response('oops', { status: 502, headers: { 'Content-Type': 'text/plain' } }))
    await expect(createIdentityApi({ fetch: plain.fetch }).listConnectors(null)).rejects.toMatchObject({ status: 502, code: null })
    const mismatch = scripted(problem(401, { code: 'UNAUTHENTICATED', status: 403 }))
    await expect(createIdentityApi({ fetch: mismatch.fetch }).readFlow('f')).rejects.toMatchObject({ status: 401, code: null })
  })

  it('连不上、被重定向（fetch 抛错）是网络错误', async () => {
    const fetch = vi.fn(async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof globalThis.fetch
    await expect(createIdentityApi({ fetch }).login({ clientId: 'c', identifier: 'u', password: 'p' })).rejects.toBeInstanceOf(IdentityNetworkError)
  })

  it('Retry-After：秒数或日期', () => {
    expect(parseRetryAfter('30')).toBe(30)
    expect(parseRetryAfter('Fri, 27 Nov 2026 10:00:30 GMT', Date.parse('Fri, 27 Nov 2026 10:00:00 GMT'))).toBe(30)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('soon')).toBeNull()
  })

  it('密码规则的四种记号', () => {
    expect(parsePasswordRule('… maxLength=128.')).toEqual({ kind: 'max-length', value: 128 })
    expect(parsePasswordRule('The new password does not satisfy the password policy: noControlCharacters.')).toEqual({ kind: 'control-characters' })
    expect(parsePasswordRule('…：noEdgeWhitespace。')).toEqual({ kind: 'edge-whitespace' })
    expect(parsePasswordRule('别的说明')).toBeNull()
  })
})

describe('连接器与开通申请', () => {
  it('发起连接器：请求体三个字段；上游地址不对就不跳', async () => {
    const ok = scripted(csrf(), json(200, { flow: 'f', redirect_uri: 'https://sso.example.test/auth?state=s', expires_at: 'x' }))
    await expect(createIdentityApi({ fetch: ok.fetch }).beginConnector({ connectorId: 'dex', clientId: 'c', tenant: 'acme', returnUrl: '/connect/authorize?client_id=c' })).resolves.toBe('https://sso.example.test/auth?state=s')
    expect(ok.calls[1]!.url).toBe('/api/identity/connectors/dex/begin')
    expect(JSON.parse(String(ok.calls[1]!.init.body))).toEqual({ client_id: 'c', tenant: 'acme', return_url: '/connect/authorize?client_id=c' })
    const bad = scripted(csrf(), json(200, { flow: 'f', redirect_uri: 'javascript:alert(1)' }))
    await expect(createIdentityApi({ fetch: bad.fetch }).beginConnector({ connectorId: 'dex', clientId: 'c', tenant: 'acme', returnUrl: '/x' })).rejects.toBeInstanceOf(IdentityNetworkError)
  })

  it('连接器目录：按租户查，丢掉格式不对的条目', async () => {
    const { fetch, calls } = scripted(json(200, { items: [{ id: 'dex', display_name: 'Dex 本机身份源', protocol: 'oidc', terminals: [] }, { id: 7 }] }))
    await expect(createIdentityApi({ fetch }).listConnectors('ac me')).resolves.toEqual([{ id: 'dex', displayName: 'Dex 本机身份源' }])
    expect(calls[0]!.url).toBe('/api/identity/connectors?tenant=ac%20me')
  })

  it('读流程：404 是读不到；确认绑定 204 是放弃', async () => {
    const missing = scripted(new Response(null, { status: 404 }))
    await expect(createIdentityApi({ fetch: missing.fetch }).readFlow('f')).resolves.toBeNull()
    const cancel = scripted(csrf(), new Response(null, { status: 204 }))
    await expect(createIdentityApi({ fetch: cancel.fetch }).flowBind({ flow: 'f', mode: 'cancel' })).resolves.toBe('cancelled')
  })

  it('开通申请组件：200 或 401 算装了，404 或连不上算没装', async () => {
    for (const [status, expected] of [[200, true], [401, true], [404, false]] as const) {
      const { fetch } = scripted(new Response(null, { status }))
      await expect(createIdentityApi({ fetch }).signupAvailable()).resolves.toBe(expected)
    }
    const down = vi.fn(async () => { throw new TypeError('x') }) as unknown as typeof globalThis.fetch
    await expect(createIdentityApi({ fetch: down }).signupAvailable()).resolves.toBe(false)
  })
})

describe('确认登录的两个接口', () => {
  const shown = {
    client: { id: 'jx-desktop', name: '匠心桌面端' },
    account: { display_name: '演示用户' },
    tenant: { id: 't1', name: '甲方科技' },
    platform: false,
    redirect: { host: '127.0.0.1:53124', loopback: true },
    expires_at: '2026-12-01T10:05:00Z',
  }

  it('读请求：GET /connect/consent?flow=，只取要显示的几项', async () => {
    const { fetch, calls } = scripted(json(200, shown))
    await expect(createIdentityApi({ fetch }).readConsent('flow-1')).resolves.toEqual({
      client: { id: 'jx-desktop', name: '匠心桌面端' },
      accountName: '演示用户',
      platform: false,
      workspaceName: '甲方科技',
      redirect: { host: '127.0.0.1:53124', loopback: true },
    })
    expect(calls.map(call => `${call.init.method} ${call.url}`)).toEqual(['GET /connect/consent?flow=flow-1'])
    expect(calls[0]!.init).toMatchObject({ credentials: 'same-origin', redirect: 'error', cache: 'no-store' })
  })

  it('读请求：404 是读不到；平台身份没有工作空间；缺的项是 null', async () => {
    const missing = scripted(problem(404, { code: 'NOT_FOUND' }))
    await expect(createIdentityApi({ fetch: missing.fetch }).readConsent('f')).resolves.toBeNull()
    const platform = scripted(json(200, { client: shown.client, account: {}, platform: true }))
    await expect(createIdentityApi({ fetch: platform.fetch }).readConsent('f')).resolves.toEqual({
      client: { id: 'jx-desktop', name: '匠心桌面端' }, accountName: null, platform: true, workspaceName: null, redirect: null,
    })
  })

  it.each([
    ['没有应用', { account: {} }],
    ['应用没有名字', { client: { id: 'jx-desktop' } }],
    ['应用的名字带控制字符', { client: { id: 'jx-desktop', name: '匠心\u0007桌面端' } }],
    ['不是对象', 'x'],
  ])('读请求：%s 当作响应不对', async (_name, body) => {
    const { fetch } = scripted(json(200, body))
    await expect(createIdentityApi({ fetch }).readConsent('f')).rejects.toBeInstanceOf(IdentityNetworkError)
  })

  it('读请求：回调的主机样子不对就不显示', async () => {
    const { fetch } = scripted(json(200, { ...shown, redirect: { host: '127.0.0.1:1/<b>', loopback: true } }))
    await expect(createIdentityApi({ fetch }).readConsent('f')).resolves.toMatchObject({ redirect: null })
  })

  it('提交决定：先取防伪令牌，再 POST /connect/consent，请求体只有 flow 与 decision', async () => {
    for (const [decision, status] of [['allow', 'allowed'], ['deny', 'denied']] as const) {
      const { fetch, calls } = scripted(csrf('RequestVerificationToken', 'tok-9'), json(200, { status }))
      await expect(createIdentityApi({ fetch }).decideConsent({ flow: 'flow-1', decision })).resolves.toBeUndefined()
      expect(calls.map(call => `${call.init.method} ${call.url}`)).toEqual(['GET /api/identity/csrf', 'POST /connect/consent'])
      expect(calls[1]!.init.headers).toMatchObject({ RequestVerificationToken: 'tok-9', 'Content-Type': 'application/json' })
      expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ flow: 'flow-1', decision })
    }
  })

  it('提交决定：记录读不到是 404；结果和提交的决定对不上当作响应不对', async () => {
    const gone = scripted(csrf(), problem(404, { code: 'NOT_FOUND' }))
    await expect(createIdentityApi({ fetch: gone.fetch }).decideConsent({ flow: 'f', decision: 'allow' })).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    const mismatch = scripted(csrf(), json(200, { status: 'denied' }))
    await expect(createIdentityApi({ fetch: mismatch.fetch }).decideConsent({ flow: 'f', decision: 'allow' })).rejects.toBeInstanceOf(IdentityNetworkError)
  })
})

describe('紧凑排版读的登录方式目录与企业搜索', () => {
  it('目录：带 client_id 读，新字段换成页面用的样子', async () => {
    const { fetch, calls } = scripted(json(200, {
      registration: false, email: true, sms: true, wechat: true,
      methods: ['wechat', 'sms', 'sso'],
      sso: { default_domain: 'huachen', domain_suffix: 'jiangxin.example', search_enabled: true },
      terms: { service_url: 'https://legal.example.test/terms', privacy_url: 'https://legal.example.test/privacy' },
    }))
    await expect(createIdentityApi({ fetch }).loginDirectory('jx-desktop')).resolves.toEqual({
      flags: { registration: false, email: true, sms: true, wechat: true },
      methods: ['wechat', 'sms', 'sso'],
      sso: { defaultDomain: 'huachen', domainSuffix: 'jiangxin.example', searchEnabled: true },
      terms: { serviceUrl: 'https://legal.example.test/terms', privacyUrl: 'https://legal.example.test/privacy' },
    })
    expect(calls.map(call => `${call.init.method} ${call.url}`)).toEqual(['GET /api/identity/login-methods?client_id=jx-desktop'])
  })

  it('目录：身份服务还没有新字段时 methods 是 null，企业 SSO 与协议取缺省', () => {
    expect(parseLoginDirectory({ registration: true, email: false, sms: false, wechat: false })).toEqual({
      flags: { registration: true, email: false, sms: false, wechat: false },
      methods: null,
      sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false },
      terms: { serviceUrl: null, privacyUrl: null },
    })
  })

  it('目录：认不出的方式丢掉、重复的只留第一个；协议链接不是 https 绝对地址就不要；域名去掉前后空白、带控制字符就不要', () => {
    const parsed = parseLoginDirectory({
      methods: ['sms', 'fax', 'sms', 'password', 7],
      sso: { default_domain: '  huachen ', domain_suffix: 'bad\u0007suffix', search_enabled: 'yes' },
      terms: { service_url: 'javascript:alert(1)', privacy_url: '/legal/privacy' },
    })
    expect(parsed.methods).toEqual(['sms', 'password'])
    expect(parsed.sso).toEqual({ defaultDomain: 'huachen', domainSuffix: null, searchEnabled: false })
    expect(parsed.terms).toEqual({ serviceUrl: null, privacyUrl: null })
    expect(parseLoginDirectory({ methods: 'wechat' }).methods).toBeNull()
  })

  it('企业搜索：GET /sso/enterprises?q=，结果在 items 里，丢掉格式不对的条目；搜索没开时的 404 照样抛出', async () => {
    const { fetch, calls } = scripted(
      json(200, { items: [{ name: '华辰精工', domain: 'huachen' }, { name: '', domain: 'x' }, { name: '缺域名' }, 'x'] }),
      json(200, [{ name: '华辰智能装备', domain: 'hczb' }]),
      problem(404, { code: 'NOT_FOUND' }),
    )
    const api = createIdentityApi({ fetch })
    await expect(api.searchEnterprises('华辰 精工')).resolves.toEqual([{ name: '华辰精工', domain: 'huachen' }])
    await expect(api.searchEnterprises('华辰')).rejects.toBeInstanceOf(IdentityNetworkError)
    await expect(api.searchEnterprises('华辰')).rejects.toMatchObject({ status: 404 })
    expect(calls[0]!.url).toBe('/api/identity/sso/enterprises?q=' + encodeURIComponent('华辰 精工'))
  })

  it('扫码轮询认 scanned：已经扫了、等手机上确认', async () => {
    const { fetch } = scripted(csrf(), json(200, { status: 'scanned' }))
    await expect(createIdentityApi({ fetch }).pollWechat({ clientId: 'jx-desktop', challengeId: 'qr' })).resolves.toEqual({ kind: 'scanned' })
  })
})

describe('个人中心本人改密', () => {
  const input = { clientId: 'console', subject: 'current', identifier: 'operator', current: 'test-before', next: 'test-after' }
  const signal = new AbortController().signal
  const signed = () => json(200, { status: 'authenticated' })
  const selection = () => json(200, { status: 'selection_required', ticket: 'tk', expires_at: '2026-11-27T10:05:00Z',
    choices: [{ membership_id: 'm1', tenant_id: 't1', tenant_code: 'acme', tenant_name: '甲方', display_name: '演示用户', platform: false }] })
  it('仅在身份服务同源验证当前密码与主体，每次写入独立取防伪头，支持 204', async () => {
    const { fetch, calls } = scripted(csrf(), signed(), json(200, { person_id: input.subject }),
      csrf('X-Test-Proof', 'test-only'), new Response(null, { status: 204 }))
    await createIdentityApi({ fetch }).changeOwnPassword(input, signal)
    expect(calls.map(c => c.url)).toEqual(['/api/identity/csrf', '/api/identity/login', '/api/identity/me',
      '/api/identity/csrf', '/api/identity/me/password'])
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ client_id: 'console', identifier: input.identifier, password: input.current, tenant_id: null })
    expect(calls[4]!.init).toMatchObject({ method: 'POST', headers: { 'X-Test-Proof': 'test-only' }, signal })
    expect(JSON.parse(String(calls[4]!.init.body))).toEqual({ current_password: input.current, new_password: input.next })
  })
  it('多身份登录选中原工作空间，保留服务端策略拒绝', async () => {
    const { fetch, calls } = scripted(csrf(), selection(), csrf(), signed(), json(200, { person_id: input.subject, membership_id: 'm1' }),
      csrf(), problem(400, { code: 'PASSWORD_POLICY_VIOLATION' }))
    await expect(createIdentityApi({ fetch }).changeOwnPassword({ ...input, membershipId: 'm1' }, signal))
      .rejects.toMatchObject({ status: 400, code: 'PASSWORD_POLICY_VIOLATION' })
    expect(JSON.parse(String(calls[3]!.init.body))).toEqual({ ticket: 'tk', membership_id: 'm1' })
  })
  it.each([
    [() => [selection()], 'ACCOUNT_CHANGED'],
    [() => [signed(), json(200, { person_id: 'other' })], 'ACCOUNT_CHANGED'],
    [() => [signed(), json(200, { person_id: 'current', membership_id: 'other' })], 'ACCOUNT_CHANGED'],
    [() => [json(200, { status: 'password_change_required', ticket: 'pt', expires_at: '2026-11-27T10:05:00Z' })], 'LOGIN_REQUIRED'],
  ] as const)('身份或工作空间不一致、首登时禁止发送新密码 %#', async (replies, code) => {
    const { fetch, calls } = scripted(csrf(), ...replies())
    await expect(createIdentityApi({ fetch }).changeOwnPassword(input, signal)).rejects.toMatchObject({ code })
    expect(calls.every(c => !String(c.init.body).includes(input.next))).toBe(true)
  })
})

it('取消的 fetch 抛出 TypeError 时仍识别为取消，实际断网照常报错', async () => {
  const api = createIdentityApi({ fetch: async () => { throw new TypeError('fetch failed') } })
  const controller = new AbortController()
  controller.abort()
  await expect(api.loginDirectory('console', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  await expect(api.loginDirectory('console', new AbortController().signal)).rejects.toBeInstanceOf(IdentityNetworkError)
})

describe('微信账号绑定接口', () => {
  it('服务未开放或响应不合法时不把账号显示为未绑定', async () => {
    const { fetch } = scripted(json(404, {}), json(200, { bound: 'false' }), json(200, { bound: true }))
    const api = createIdentityApi({ fetch })
    await expect(api.wechatBinding()).rejects.toMatchObject({ status: 404 })
    await expect(api.wechatBinding()).rejects.toBeInstanceOf(IdentityNetworkError)
    await expect(api.wechatBinding()).resolves.toEqual({ bound: true })
  })

  it('绑定与解绑走防伪校验，仅接受短期有效的图片数据', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgo='
    const { fetch, calls } = scripted(
      csrf(), json(200, { qr_image: 'https://example.org/qr', expires_in: 60 }),
      csrf(), json(200, { qr_image: png, expires_in: 0 }),
      csrf(), json(200, { qr_image: png, expires_in: 60 }),
      csrf(), new Response(null, { status: 204 }),
    )
    const api = createIdentityApi({ fetch })
    await expect(api.bindWechat()).rejects.toBeInstanceOf(IdentityNetworkError)
    await expect(api.bindWechat()).rejects.toBeInstanceOf(IdentityNetworkError)
    const ticket = await api.bindWechat()
    expect(ticket.image.type).toBe('image/png')
    expect(ticket.expiresIn).toBe(60)
    await api.unbindWechat()
    expect(calls.at(-1)?.url).toBe('/api/identity/wechat/binding/remove')
    expect(calls.filter(call => call.url.endsWith('/csrf'))).toHaveLength(4)
  })
})
