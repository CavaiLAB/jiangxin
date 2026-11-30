import { vi, type Mock } from 'vitest'
import type { ConnectorFlow, IdentityApi, LoginTicket, SignInOutcome, WorkspaceChoice } from '../src/lib/api.ts'
import { IdentityApiError, LoginTicket as Ticket } from '../src/lib/api.ts'
import type { UpstreamUrl } from '../src/lib/entry.ts'

type FakeApi = { [K in keyof IdentityApi]: Mock<IdentityApi[K]> }

/** 单测用的接口替身：每个方法都是 vi.fn（传进来的实现也包成 vi.fn），用例按需改返回值。 */
export function fakeApi(overrides: Partial<IdentityApi> = {}): FakeApi {
  const defaults: IdentityApi = {
    firstRun: async () => 'complete',
    createFirstOperator: async () => {},
    loginMethods: async () => ({ registration:false, email:false, sms:false, wechat:false }),
    requestCode: async () => ({ id:'challenge', expiresIn:300, retryAfter:60 }),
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

export function apiError(status: number, code: string | null, extra: ConstructorParameters<typeof IdentityApiError>[2] = {}): IdentityApiError {
  return new IdentityApiError(status, code, extra)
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
