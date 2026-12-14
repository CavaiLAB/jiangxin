import { vi, type Mock } from 'vitest'
import type { ConnectorFlow, ConsentRequest, IdentityApi, InvitationSummary, LoginDirectory, LoginTicket, SignInOutcome, WorkspaceChoice } from '../src/lib/api.ts'
import { IdentityApiError, LoginTicket as Ticket } from '../src/lib/api.ts'
import type { LinkUrl, UpstreamUrl } from '../src/lib/entry.ts'

type FakeApi = { [K in keyof IdentityApi]-?: Mock<NonNullable<IdentityApi[K]>> }

/** 单测用的接口替身：每个方法都是 vi.fn（传进来的实现也包成 vi.fn），用例按需改返回值。 */
export function fakeApi(overrides: Partial<IdentityApi> = {}): FakeApi {
  const invitations = new Map<string, InvitationSummary>()
  const defaults: IdentityApi = {
    wechatBinding: async () => ({ bound: false }),
    bindWechat: async () => ({ image: new Blob(), expiresIn: 60 }),
    unbindWechat: async () => {},
    openAccountView: async signal => ({ signal, verify: async () => {} }),
    myConnections: async () => ({ items: [] }),
    myConnectionUsage: async () => ({ from: '2026-11-03', to: '2026-12-02', items: [] }),
    connectionFlow: async () => { throw new Error('未设置') },
    disconnectConnection: async () => ({ upstream_revocation: 'revoked' }),
    beginConnection: async () => { throw new Error('未设置') },
    firstRun: async () => 'complete',
    readSetupStatus: async signal => ({
      state: await (overrides.firstRun ? overrides.firstRun(signal) : Promise.resolve('complete' as const)),
    }),
    probeSetupConnection: async input => ({
      ok: true,
      target: input.target,
      latencyMs: 12,
      detail: `${input.target} ok`,
    }),
    browseSetupDirectories: async input => {
      const base = input.path ?? '/var/lib/jiangxin/data'
      const current = input.createName ? `${base.replace(/\/+$/, '')}/${input.createName}` : base
      return {
        current,
        parent: current === '/' ? null : current.slice(0, current.lastIndexOf('/')) || '/',
        breadcrumbs: [{ name: '/', path: '/' }, ...current.split('/').filter(Boolean).map((name, index, parts) =>
          ({ name, path: '/' + parts.slice(0, index + 1).join('/') }))],
        presets: [
          { label: '默认数据目录', path: '/var/lib/jiangxin/data' },
          { label: '/data 数据盘', path: '/data' },
        ],
        directories: [
          { name: 'data', path: `${current.replace(/\/+$/, '')}/data` },
          { name: 'storage', path: `${current.replace(/\/+$/, '')}/storage` },
        ],
      }
    },
    createFirstOperator: async () => {},
    loginDirectory: async () => directory(),
    searchEnterprises: async () => [],
    requestCode: async () => ({ id:'challenge', expiresIn:300, retryAfter:60 }),
    resolveInvitationCode: async code => ({ token: 'inv_example', inviteCode: code.replace(/[\s-]+/g, '').toUpperCase(), tenantName: '甲方科技', organizationName: '工业智能体工程部' }),
    getInvitation: async token => invitations.get(token) ?? invitation(),
    sendInvitationCode: async () => ({ id: 'invite-challenge', expiresIn: 300, retryAfter: 60 }),
    submitInvitationApplication: async (token, { email, displayName }) => {
      const summary = invitations.get(token) ?? invitation()
      const result = {
        status: 'pending_approval' as const,
        tenantName: summary.tenantName,
        organizationName: summary.organizationName,
        positionName: summary.positionName,
        application: { id: 'application-1', email, displayName },
      }
      invitations.set(token, { ...summary, ...result })
      return result
    },
    loginWithCode: async () => ({ kind:'authenticated' }),
    register: async () => {},
    startWechat: async () => { throw new Error('未设置') },
    pollWechat: async () => ({ kind:'pending' }),
    login: async () => ({ kind: 'authenticated' }) as SignInOutcome,
    select: async () => ({ kind: 'authenticated' }) as SignInOutcome,
    changePassword: async () => ({ kind: 'authenticated' }) as SignInOutcome,
    beginSwitch: async () => selection(),
    listConnectors: async () => [],
    beginConnector: async () => 'https://sso.example.test/auth' as UpstreamUrl,
    readFlow: async () => null,
    flowSignIn: async () => { throw new Error('未设置') },
    flowBind: async () => 'authenticated' as const,
    readConsent: async () => consent(),
    decideConsent: async () => {},
    signupAvailable: async () => false,
  }
  const merged = { ...defaults, ...overrides }
  return Object.fromEntries(Object.entries(merged).map(([name, implementation]) => [name, vi.fn(implementation)])) as unknown as FakeApi
}

export function ticket(): LoginTicket {
  return new Ticket('opaque-ticket-value', new Date(Date.now() + 5 * 60_000))
}

export const CHOICES: readonly WorkspaceChoice[] = [
  { key: 'member:m-acme', membershipId: 'm-acme', tenantId: 't-acme', tenantCode: 'acme', tenantName: '甲方科技', displayName: '演示用户', platform: false, tenantAdmin: true },
  { key: 'member:m-beta', membershipId: 'm-beta', tenantId: 't-beta', tenantCode: 'beta', tenantName: '乙方贸易', displayName: '演示用户（乙方）', platform: false, tenantAdmin: false },
]

export function selection(choices: readonly WorkspaceChoice[] = CHOICES): SignInOutcome {
  return { kind: 'select', ticket: ticket(), choices }
}

export function pendingWorkspace(overrides: Partial<WorkspaceChoice> = {}): WorkspaceChoice {
  return {
    key: 'application:application-1', membershipId: null, tenantId: 't-research', tenantCode: 'research', tenantName: '装备研究院',
    displayName: '演示用户', platform: false, tenantAdmin: false, pending: true, applicationId: 'application-1',
    organizationName: '产线联调实验室', positionName: '联调工程师', submittedAt: '2026-12-10T00:05:00Z', ...overrides,
  }
}

export function invitation(overrides: Partial<InvitationSummary> = {}): InvitationSummary {
  return {
    status: 'ready', tenantName: '甲方科技', organizationName: '工业智能体工程部', positionName: '工艺知识库工程师',
    lockedEmail: 'invitee@example.test', application: null, ...overrides,
  }
}

export function apiError(status: number, code: string | null, extra: ConstructorParameters<typeof IdentityApiError>[2] = {}): IdentityApiError {
  return new IdentityApiError(status, code, extra)
}

/** 一次等人确认的登录请求：应用的名字是身份服务登记的那个，和授权请求里的 client_id（jx-shell）对得上。 */
export function consent(overrides: Partial<ConsentRequest> = {}): ConsentRequest {
  return {
    client: { id: 'jx-shell', name: '匠心桌面端' },
    accountName: '演示用户',
    platform: false,
    workspaceName: '甲方科技',
    redirect: { host: '127.0.0.1:53124', loopback: true },
    ...overrides,
  }
}

export function flow(overrides: Partial<ConnectorFlow> = {}): ConnectorFlow {
  return {
    flow: 'f-1',
    next: 'bind',
    connector: { id: 'dex', displayName: 'Dex 本机身份源' },
    binding: { external: { displayName: null, email: 'alice@dex.local', username: 'alice' }, allowJit: false, verified: false, account: null },
    errorCode: null,
    returnUrl: null,
    ...overrides,
  }
}

/** 登录方式目录（网页登录页与紧凑排版都读它）：缺省是身份服务还没有新字段时的样子（四个开关都关、没有 methods）。 */
export function directory(overrides: Partial<Omit<LoginDirectory, 'flags' | 'sso' | 'terms'>> & {
  flags?: Partial<LoginDirectory['flags']>
  sso?: Partial<LoginDirectory['sso']>
  terms?: { serviceUrl?: string | null; privacyUrl?: string | null }
} = {}): LoginDirectory {
  return {
    methods: overrides.methods ?? null,
    flags: { registration: false, email: false, sms: false, wechat: false, ...overrides.flags },
    sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, emailDomains: [], ...overrides.sso },
    terms: {
      serviceUrl: (overrides.terms?.serviceUrl ?? null) as LinkUrl | null,
      privacyUrl: (overrides.terms?.privacyUrl ?? null) as LinkUrl | null,
    },
    emailPolicy: overrides.emailPolicy ?? null,
    enterprise: overrides.enterprise ?? null,
    application: overrides.application ?? null,
  }
}
