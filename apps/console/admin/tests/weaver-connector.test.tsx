// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApi, RequestError, type OperationsApi, type WeaverConnectorConfig, type WeaverConnectorInput,
} from '../src/api'
import { currentRoute, routePath } from '../src/console-route'
import { OrganizationDirectory } from '../src/pages/OrganizationDirectory'
import { UsersManagement } from '../src/pages/UsersManagement'
import { WeaverConnector, WeaverQuickSyncModal } from '../src/pages/WeaverConnector'

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
})

function sampleWeaverConfig(overrides: Partial<WeaverConnectorConfig> = {}): WeaverConnectorConfig {
  return {
    tenantId: 't-factory',
    tenantCode: 'factory',
    spaceName: '制造空间',
    enabled: true,
    displayName: '泛微 OA',
    baseUrl: 'https://oa.example.com',
    allowHttp: false,
    allowedInternalIps: ['10.10.20.15'],
    directorySyncEnabled: true,
    syncAppId: '11111111-2222-4333-8444-555555555555',
    hasSyncRegistration: false,
    subcompanyPath: '/api/hrm/resful/getHrmsubcompanyWithPage',
    departmentPath: '/api/hrm/resful/getHrmdepartmentWithPage',
    jobTitlePath: '/api/hrm/resful/getHrmJobtitleInfoWithPage',
    userPath: '/api/hrm/resful/getHrmUserInfoWithPage',
    accountMatchRule: 'loginid',
    autoSyncIntervalMinutes: 30,
    lastSyncedAt: null,
    lastSyncStatus: 'never',
    lastSyncSummary: null,
    ssoEnabled: true,
    ssoMode: 'oauth2',
    ssoClientId: 'jiangxin',
    hasSsoSecret: true,
    authorizePath: '/papi/sso/oauth2.0/authorize',
    tokenPath: '/papi/sso/oauth2.0/accessToken',
    profilePath: '/papi/sso/oauth2.0/profile',
    subjectField: 'loginid',
    callbackUri: 'https://jx.example.com/connect/callback/weaver',
    mappedCounts: { subcompanies: 2, departments: 5, positions: 8, members: 42 },
    revision: 3,
    updatedAt: '2026-12-12T06:00:00Z',
    ...overrides,
  }
}

describe('泛微 OA (Ecology 9) 连接器与目录同步工作台', () => {
  it('路由与 api.ts 准确对接泛微连接器配置、注册握手、探测与增量同步接口', async () => {
    expect(routePath('weaver-connector')).toBe('/admin/?section=weaver-connector')
    history.replaceState(null, '', '/admin/?section=weaver-connector')
    expect(currentRoute()).toBe('weaver-connector')

    const calls: { url: string; method: string }[] = []
    const send = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ url, method })
      if (url === '/auth/csrf') {
        return new Response(JSON.stringify({ headerName: 'X-CSRF', token: 'tok' }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    })

    const api = createApi(send as unknown as typeof fetch)
    const ops = api.operations!
    await ops.weaverConnector!('t-factory')
    await ops.saveWeaverConnector!('t-factory', {
      revision: 1,
      enabled: true,
      displayName: '泛微 OA',
      baseUrl: 'https://oa.example.com',
      allowHttp: false,
      allowedInternalIps: [],
      directorySyncEnabled: true,
      syncAppId: 'app-1',
      ssoEnabled: true,
      ssoMode: 'oauth2',
      ssoClientId: 'jx',
    })
    await ops.registerWeaverConnector!('t-factory')
    await ops.probeWeaverConnector!('t-factory')
    await ops.syncWeaverDirectory!('t-factory')

    expect(calls.some(c => c.url === '/api/integrations/org-console/t-factory/weaver' && c.method === 'GET')).toBe(true)
    expect(calls.some(c => c.url === '/api/integrations/org-console/t-factory/weaver' && c.method === 'PUT')).toBe(true)
    expect(calls.some(c => c.url === '/api/integrations/org-console/t-factory/weaver/register' && c.method === 'POST')).toBe(true)
    expect(calls.some(c => c.url === '/api/integrations/org-console/t-factory/weaver/probe' && c.method === 'POST')).toBe(true)
    expect(calls.some(c => c.url === '/api/integrations/org-console/t-factory/weaver/sync' && c.method === 'POST')).toBe(true)
  })

  it('缺少连接器接口时保留企业选择和复查，接口就绪才允许提交', async () => {
    const user = userEvent.setup()
    const weaverConnector = vi.fn().mockRejectedValueOnce(new RequestError(404)).mockResolvedValue(sampleWeaverConfig())
    const api = { spaces: vi.fn().mockResolvedValue({ items: [
      { tenantId: 't-factory', code: 'factory', name: '制造空间', status: 'active' },
    ] }), weaverConnector }
    const onAccessError = vi.fn()
    render(<WeaverConnector api={api} route="weaver-connector" navigate={vi.fn()} onAccessError={onAccessError} />)
    await screen.findByText('当前空间暂时无法使用泛微 OA 连接器')
    expect(screen.queryByRole('button', { name: '立即同步组织与人员' })).toBeNull()
    expect(screen.queryByText('保存连接与同步配置')).toBeNull()
    await user.click(screen.getByRole('button', { name: '重新检查' }))
    await screen.findByText('保存连接与同步配置')
    expect(weaverConnector).toHaveBeenCalledTimes(2)
    expect(onAccessError).not.toHaveBeenCalled()
  })

  it('快捷同步缺接口时不允许执行，复查时的权限错误仍上报', async () => {
    const user = userEvent.setup()
    const forbidden = new RequestError(403)
    const onError = vi.fn()
    const api = { weaverConnector: vi.fn().mockRejectedValueOnce(new RequestError(404)).mockRejectedValue(forbidden) }
    render(<WeaverQuickSyncModal api={api} tenant="t-factory" onError={onError}
      close={vi.fn()} onSynced={vi.fn()} navigate={vi.fn()} />)
    await screen.findByText('当前空间暂时无法使用泛微 OA 连接器')
    expect(screen.queryByText('立即增量同步')).toBeNull()
    await user.click(screen.getByRole('button', { name: '重新检查' }))
    await screen.findByRole('alert')
    expect(onError).toHaveBeenCalledWith(forbidden)
  })

  it('连接器工作台支持连通性探测、RSA 注册握手、目录同步及 OAuth2 / E9 Token 模式切换保存', async () => {
    const user = userEvent.setup()
    let current = sampleWeaverConfig()
    let savedPayload: WeaverConnectorInput | null = null

    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({
        items: [{ tenantId: 't-factory', code: 'factory', name: '制造空间', status: 'active', memberCount: 42, pendingApprovalCount: 0, createdAt: '2026-12-01T00:00:00Z' }],
      }),
      weaverConnector: vi.fn(async () => current),
      saveWeaverConnector: vi.fn(async (_tenant, input) => {
        savedPayload = input
        current = {
          ...current,
          ssoMode: (input.ssoMode ?? 'oauth2'),
          authorizePath: input.authorizePath ?? current.authorizePath,
          tokenPath: input.tokenPath ?? current.tokenPath,
          revision: current.revision + 1,
        }
        return current
      }),
      probeWeaverConnector: vi.fn().mockResolvedValue({
        ok: true,
        stage: 'hrm_subcompany',
        message: '泛微 Ecology 9 分部接口连通正常',
        sampleSubcompanyCount: 3,
      }),
      registerWeaverConnector: vi.fn(async () => {
        current = { ...current, hasSyncRegistration: true, revision: current.revision + 1 }
        return { ok: true, message: 'RSA 公钥握手注册成功', connector: current }
      }),
      syncWeaverDirectory: vi.fn(async () => {
        const summary = {
          subcompanies: 2,
          departments: 5,
          positions: 8,
          activeMembers: 42,
          disabledMembers: 2,
          skippedOffboarded: 1,
          preboundIdentities: 42,
          errorMessage: null,
        }
        current = {
          ...current,
          lastSyncStatus: 'succeeded',
          lastSyncedAt: '2026-12-12T07:30:00Z',
          lastSyncSummary: summary,
          revision: current.revision + 1,
        }
        return { ok: true, summary, connector: current }
      }),
    }

    const navigate = vi.fn()
    render(<WeaverConnector api={ops} route="weaver-connector" navigate={navigate} onAccessError={vi.fn()} />)

    await screen.findByText('泛微 OA 连接器（Ecology 9）')
    expect(await screen.findByText('42 人')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '测试连通性' }))
    expect(await screen.findByText(/首批读取到 3 个分部节点/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'RSA 注册握手' }))
    expect(await screen.findByText('RSA 公钥握手注册成功')).toBeTruthy()
    expect(await screen.findByText('已完成 RSA 公钥与秘钥协商')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '立即同步组织与人员' }))
    expect(await screen.findByText(/增量同步完成：分部 2 个、部门 5 个、岗位 8 个、在职人员 42 人/)).toBeTruthy()

    // 切换到泛微单点登录配置分栏，将协议模式切换为 e9_token，默认路径自动切至 /wui/index.html 与 /ssologin/checkToken
    await user.click(screen.getByRole('button', { name: '泛微单点登录 (SSO)' }))
    expect(screen.getByText('https://jx.example.com/connect/callback/weaver')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '单点登录协议模式' }))
    await user.click(await screen.findByRole('option', { name: /泛微 E9 统一认证 Token/ }))
    expect((screen.getByLabelText('泛微授权跳转路径') as HTMLInputElement).value).toBe('/wui/index.html')
    expect((screen.getByLabelText('泛微 SSO 令牌核验路径') as HTMLInputElement).value).toBe('/ssologin/checkToken')

    await user.click(screen.getByRole('button', { name: '保存单点登录配置' }))
    await waitFor(() => expect(savedPayload).toBeTruthy())
    expect(savedPayload!.ssoMode).toBe('e9_token')
    expect(savedPayload!.authorizePath).toBe('/wui/index.html')
    expect(savedPayload!.tokenPath).toBe('/ssologin/checkToken')

    // 查看 OA 管理员开通指引分栏
    await user.click(screen.getByRole('button', { name: 'OA 管理员开通指引' }))
    expect(screen.getByLabelText('泛微许可证 SQL').textContent).toContain('ECOLOGY_BIZ_EC')
  })

  it('用户管理与组织管理工具栏均提供「泛微同步」快捷弹窗并支持一键增量拉取或跳转连接器设置', async () => {
    const user = userEvent.setup()
    const syncWeaverDirectory = vi.fn().mockResolvedValue({
      ok: true,
      summary: {
        subcompanies: 1,
        departments: 3,
        positions: 4,
        activeMembers: 18,
        disabledMembers: 0,
        skippedOffboarded: 0,
        preboundIdentities: 18,
      },
      connector: sampleWeaverConfig(),
    })

    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({
        items: [{ tenantId: 't-factory', code: 'factory', name: '制造空间', status: 'active', memberCount: 18, pendingApprovalCount: 0, createdAt: '2026-12-01T00:00:00Z' }],
      }),
      organizationDirectory: vi.fn().mockResolvedValue({
        organizations: [{ id: 'org-1', parentId: null, orgType: 'company', name: '制造总公司', code: 'hq', sortOrder: 1, status: 'active', depth: 0, leaderMembershipId: null, leaderName: null }],
        positions: [],
        groups: [],
      }),
      rbac: vi.fn().mockResolvedValue({ roles: [], identities: [], actions: [], permissionGroups: [] }),
      invitations: vi.fn().mockResolvedValue({
        invitations: [],
        applications: [],
        globalSettings: { enabled: true, defaultExpiresDays: 7, defaultRequireApproval: true },
        departmentSettings: [],
      }),
      members: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      weaverConnector: vi.fn().mockResolvedValue(sampleWeaverConfig()),
      syncWeaverDirectory,
    }

    const navigate = vi.fn()
    const usersView = render(<UsersManagement api={ops} route="users" navigate={navigate} onAccessError={vi.fn()} />)
    const syncBtn = await screen.findByRole('button', { name: '泛微同步' })
    await user.click(syncBtn)
    await screen.findByRole('dialog', { name: '从泛微 OA 同步组织与人员' })
    await user.click(screen.getByRole('button', { name: '立即增量同步' }))
    expect(await screen.findByText(/在职人员 18 人/)).toBeTruthy()
    expect(syncWeaverDirectory).toHaveBeenCalledWith('t-factory')

    await user.click(screen.getByRole('button', { name: '连接器设置' }))
    expect(navigate).toHaveBeenCalledWith('weaver-connector')
    usersView.unmount()

    render(<OrganizationDirectory api={ops} route="org-directory" navigate={navigate} onAccessError={vi.fn()} />)
    await screen.findAllByText('制造总公司')
    await user.click(screen.getByRole('button', { name: '泛微同步' }))
    expect(await screen.findByRole('dialog', { name: '从泛微 OA 同步组织与人员' })).toBeTruthy()
  })
})
