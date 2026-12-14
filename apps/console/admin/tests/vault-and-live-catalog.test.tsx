// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  mergeDynamicProviders, ModelServicesPage,
  type Catalog, type Directory, type ModelGatewayApi, type VaultItem, type VaultOverview, type VaultUpstreamOption,
} from '@jx/compute-inference'
import { parseDotEnvEntries, VaultReferencePicker, VaultWorkbench } from '@jx/vault/admin'
import type { Integrations, LoginMethodSettings } from '@jx/integrations'
import { App } from '../src/App'
import { createApi } from '../src/api'
import { assignGatewayMenus } from '../src/applications'
import { defaultPluginRouteForApp } from '../src/console-route'
import { createConsoleHost } from '../src/host'

beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const sampleVaultItem: VaultItem = {
  id: 'deepseek-prod',
  name: 'DeepSeek 生产密钥组',
  category: 'model-provider',
  environment: 'production',
  folderPath: '/models/deepseek',
  description: '生产主备双密钥自动切换',
  targetUrl: 'https://api.deepseek.com',
  providerPreset: 'deepseek',
  tags: ['llm', 'core'],
  referenceUri: 'vault://production/deepseek-prod',
  currentVersion: 2,
  revision: 2,
  createdAt: '2026-12-11T01:00:00Z',
  updatedAt: '2026-12-11T02:00:00Z',
  updatedBy: 'operator',
  lastRotatedAt: '2026-12-11T02:00:00Z',
  secretCount: 2,
  configCount: 1,
  entries: [
    { key: 'BASE_URL', value: 'https://api.deepseek.com', maskedValue: 'https://api.deepseek.com', isSecret: false, comment: '接口地址' },
    { key: 'API_KEY', value: null, maskedValue: 'sk-••••1111', isSecret: true, comment: '主密钥' },
    { key: 'API_KEY_2', value: null, maskedValue: 'sk-••••2222', isSecret: true, comment: '备用密钥' },
  ],
  referencedBy: [{ id: 'deepseek', label: 'DeepSeek', provider: 'openai-compatible', baseUrl: 'https://api.deepseek.com' }],
}

const sampleLoginVaultItem: VaultItem = {
  id: 'service-account',
  name: 'paypal.com',
  category: 'login-credential',
  environment: 'shared',
  folderPath: '/accounts',
  description: '',
  targetUrl: 'paypal.com',
  providerPreset: null,
  tags: [],
  referenceUri: 'vault://shared/service-account',
  currentVersion: 1,
  revision: 1,
  createdAt: '2026-12-11T01:00:00Z',
  updatedAt: '2026-12-11T01:00:00Z',
  updatedBy: 'operator',
  lastRotatedAt: '2026-12-11T01:00:00Z',
  secretCount: 1,
  configCount: 1,
  entries: [
    { key: 'USERNAME', value: 'ops@example.com', maskedValue: 'ops@example.com', isSecret: false, comment: '账号' },
    { key: 'PASSWORD', value: null, maskedValue: '••••••••', isSecret: true, comment: '密码' },
  ],
  referencedBy: [],
}

test('parseDotEnvEntries 解析多行 .env 并自动区分加密密钥与明文地址', () => {
  const parsed = parseDotEnvEntries(`
    # 注释行忽略
    export BASE_URL="https://api.deepseek.com"
    API_KEY='sk-secret-1111'
    API_KEY_2=sk-secret-2222
    DEFAULT_MODEL=deepseek-v4-pro
  `)
  expect(parsed).toEqual([
    { key: 'BASE_URL', value: 'https://api.deepseek.com', isSecret: false, comment: '' },
    { key: 'API_KEY', value: 'sk-secret-1111', isSecret: true, comment: '' },
    { key: 'API_KEY_2', value: 'sk-secret-2222', isSecret: true, comment: '' },
    { key: 'DEFAULT_MODEL', value: 'deepseek-v4-pro', isSecret: false, comment: '' },
  ])
})

test('保险库工作台支持分类/环境筛选、.env 批量导入新建、受控查看明文、历史版本回滚与跳转模型服务', async () => {
  const user = userEvent.setup()
  let items: VaultItem[] = [sampleVaultItem, sampleLoginVaultItem]

  const saveVaultItem = vi.fn(async (input) => {
    items = [
      ...items.filter(x => x.id !== input.id),
      {
        ...sampleVaultItem,
        id: input.id,
        name: input.name,
        category: input.category,
        environment: input.environment,
        folderPath: input.folderPath ?? '/',
        description: input.description ?? '',
        targetUrl: input.targetUrl ?? null,
        providerPreset: input.providerPreset ?? null,
        tags: input.tags ?? [],
        referenceUri: `vault://${input.environment}/${input.id}`,
        currentVersion: 1,
        revision: 1,
        secretCount: input.entries.filter((e: { isSecret: boolean }) => e.isSecret).length,
        configCount: input.entries.filter((e: { isSecret: boolean }) => !e.isSecret).length,
        entries: input.entries.map((e: { key: string; value?: string | null; isSecret: boolean; comment?: string | null }) => ({
          key: e.key,
          value: e.isSecret ? null : (e.value ?? ''),
          maskedValue: e.isSecret ? 'sk-••••8888' : (e.value ?? ''),
          isSecret: e.isSecret,
          comment: e.comment ?? null,
        })),
        referencedBy: [],
      },
    ]
  })
  const revealVaultItem = vi.fn(async (_id: string, key?: string) => ({
    id: 'deepseek-prod',
    version: 2,
    revealedAt: '2026-12-11T02:30:00Z',
    values: { [key || 'API_KEY']: 'sk-real-secret-1111' },
  }))
  const rollbackVaultItem = vi.fn(async () => {})
  const useInModel = vi.fn()

  const api: ModelGatewayApi = {
    catalog: async () => ({ upstreams: [], models: [] }),
    directory: async () => ({ source: 'Models.dev', fetchedAt: null, stale: false, models: [] }),
    probe: async () => {},
    saveUpstream: async () => {},
    batchModels: async () => {},
    saveModel: async () => {},
    publish: async () => {},
    remove: async () => {},
    discover: async () => {},
    vaultItems: vi.fn(async (): Promise<VaultOverview> => ({
      items,
      summary: {
        total: items.length,
        byCategory: {
          'model-provider': items.filter(i => i.category === 'model-provider').length,
          'login-credential': items.filter(i => i.category === 'login-credential').length,
        },
        byEnvironment: { production: 1, shared: 1 },
        linkedUpstreams: 1,
      },
    })),
    vaultVersions: vi.fn(async () => ({
      itemId: 'deepseek-prod',
      currentVersion: 2,
      revision: 2,
      versions: [
        { version: 2, summary: '轮换主密钥', changedKeys: ['API_KEY'], entryCount: 3, secretCount: 2, keys: [], createdAt: '2026-12-11T02:00:00Z', createdBy: 'operator' },
        { version: 1, summary: '初始创建', changedKeys: ['BASE_URL', 'API_KEY'], entryCount: 2, secretCount: 1, keys: [], createdAt: '2026-12-11T01:00:00Z', createdBy: 'operator' },
      ],
    })),
    saveVaultItem,
    revealVaultItem,
    rollbackVaultItem,
    deleteVaultItem: vi.fn(async () => {}),
  }

  render(<VaultWorkbench api={api} onUseInModelService={useInModel} />)
  await screen.findByText('DeepSeek 生产密钥组')
  expect(screen.getByText('paypal.com')).toBeTruthy()

  // 分类筛选胶囊（类似截图 2：登录信息）
  const pills = screen.getByRole('group', { name: '保险库分类筛选' })
  await user.click(within(pills).getByRole('button', { name: /登录信息/ }))
  expect(screen.queryByText('DeepSeek 生产密钥组')).toBeNull()
  expect(screen.getByText('paypal.com')).toBeTruthy()
  await user.click(within(pills).getByRole('button', { name: /全部/ }))

  // 打开详情抽屉，测试受控查看明文与版本回滚
  await user.click(screen.getByText('DeepSeek 生产密钥组'))
  const drawer = await screen.findByRole('dialog', { name: /DeepSeek 生产密钥组/ })
  expect(within(drawer).getByText('sk-••••1111')).toBeTruthy()

  await user.click(within(drawer).getByRole('button', { name: '查看 API_KEY' }))
  await waitFor(() => expect(within(drawer).getByText('sk-real-secret-1111')).toBeTruthy())
  expect(revealVaultItem).toHaveBeenCalledWith('deepseek-prod', 'API_KEY')

  await user.click(within(drawer).getByRole('button', { name: '隐藏 API_KEY' }))
  expect(within(drawer).queryByText('sk-real-secret-1111')).toBeNull()

  await user.click(within(drawer).getByRole('button', { name: '回滚至 v1' }))
  await waitFor(() => expect(rollbackVaultItem).toHaveBeenCalledWith('deepseek-prod', 1, 2))

  await user.click(within(drawer).getByRole('button', { name: '用于添加模型供应商' }))
  expect(useInModel).toHaveBeenCalledWith(expect.objectContaining({ id: 'deepseek-prod' }))

  // 新建环境变量配置组并测试 .env 批量粘贴导入
  await user.click(screen.getByRole('button', { name: /添加项目/ }))
  await user.click(await screen.findByRole('menuitem', { name: /环境变量配置组/ }))
  const createDialog = await screen.findByRole('dialog', { name: '新建保险库项目' })
  await user.type(within(createDialog).getByLabelText('项目名称'), 'OpenRouter 共享环境')
  await user.type(within(createDialog).getByLabelText('项目编号'), 'openrouter-env')
  await user.click(within(createDialog).getByRole('button', { name: '粘贴 .env 批量导入' }))
  await user.type(
    within(createDialog).getByLabelText('粘贴 .env 内容'),
    'BASE_URL=https://openrouter.ai/api/v1\nOPENROUTER_API_KEY=sk-or-live-8888',
  )
  await user.click(within(createDialog).getByRole('button', { name: '解析并合并条目' }))
  await user.click(within(createDialog).getByRole('button', { name: '创建保险库项目' }))

  await waitFor(() => expect(saveVaultItem).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'openrouter-env',
      name: 'OpenRouter 共享环境',
      category: 'env-config',
      entries: expect.arrayContaining([
        expect.objectContaining({ key: 'BASE_URL', value: 'https://openrouter.ai/api/v1', isSecret: false }),
        expect.objectContaining({ key: 'OPENROUTER_API_KEY', value: 'sk-or-live-8888', isSecret: true }),
      ]),
    }),
    false,
  ))
})

test('添加供应商支持合并动态供应商、强制刷新公开目录、保存前实时拉取接口最新模型与从保险库绑定凭据', async () => {
  const user = userEvent.setup()
  const merged = mergeDynamicProviders([
    { id: 'new-cloud-ai', name: 'NewCloud AI', baseUrl: 'https://api.newcloud.example/v1', documentation: null, modelCount: 12 },
  ])
  expect(merged.some(p => p.id === 'new-cloud-ai' && p.group === '公开目录')).toBe(true)

  let directoryVersion = 1
  const readDirectory = vi.fn(async (_id: string, _sig?: AbortSignal, refresh?: boolean): Promise<Directory> => {
    if (refresh) directoryVersion = 2
    return {
      source: 'Models.dev',
      fetchedAt: '2026-12-11T02:00:00Z',
      stale: false,
      models: directoryVersion === 1
        ? [{ id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', limit: { context: 131072 } }]
        : [
            { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', limit: { context: 131072 } },
            { id: 'deepseek-v5-live', name: 'DeepSeek V5 Live', limit: { context: 1048576 }, cost: { input: 0.15, output: 0.6, cache_read: 0.003 } },
          ],
    }
  })
  const refreshProviderCatalog = vi.fn(async () => ({
    source: 'Models.dev', fetchedAt: '2026-12-11T02:35:00Z', stale: false, refreshed: true, providerCount: 300, modelCount: 8284,
  }))
  const discoverPreview = vi.fn(async () => ({
    models: ['deepseek-v5-live', 'deepseek-custom-private'],
    count: 2,
    fetchedAt: '2026-12-11T02:36:00Z',
  }))
  const saveUpstream = vi.fn(async () => {})
  const vaultOptions: VaultUpstreamOption[] = [{
    id: 'deepseek-prod',
    name: 'DeepSeek 生产密钥组',
    category: 'model-provider',
    environment: 'production',
    folderPath: '/models',
    providerPreset: 'deepseek',
    baseUrl: 'https://gateway.deepseek.example/v1',
    referenceUri: 'vault://production/deepseek-prod',
    currentVersion: 2,
    apiKeys: [{ id: 'api_key', name: '主密钥', maskedKey: 'sk-••••1111' }],
  }]

  const catalog: Catalog = { upstreams: [], models: [] }
  const api: ModelGatewayApi = {
    catalog: async () => catalog,
    directory: readDirectory,
    providerCatalog: async () => ({
      source: 'Models.dev', fetchedAt: '2026-12-11T02:00:00Z', stale: false, providerCount: 300, modelCount: 8284,
      providers: [{ id: 'new-cloud-ai', name: 'NewCloud AI', baseUrl: 'https://api.newcloud.example/v1', documentation: null, modelCount: 12 }],
    }),
    refreshProviderCatalog,
    discoverPreview,
    vaultItems: async () => ({ items: [sampleVaultItem], summary: { total: 1, byCategory: { 'model-provider': 1 }, byEnvironment: { production: 1 }, linkedUpstreams: 0 } }),
    vaultUpstreamOptions: async () => vaultOptions,
    probe: async () => {},
    saveUpstream,
    batchModels: async () => {},
    saveModel: async () => {},
    publish: async () => {},
    remove: async () => {},
    discover: async () => {},
  }

  render(<ModelServicesPage api={api} catalog={catalog} onCatalog={vi.fn()} onAccessError={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: '添加供应商' }))
  const drawer = await screen.findByRole('dialog', { name: '添加供应商' })
  await within(drawer).findByText('DeepSeek V4 Pro')

  // 1. 一键强制刷新公开目录 -> 拉回最新 DeepSeek V5 Live
  await user.click(within(drawer).getByRole('button', { name: '刷新公开目录' }))
  await waitFor(() => expect(refreshProviderCatalog).toHaveBeenCalledOnce())
  await within(drawer).findByText('DeepSeek V5 Live')

  // 2. 切换为「从保险库选择」凭据 -> 自动带入保险库配置地址并展示掩码摘要
  await user.click(within(drawer).getByRole('button', { name: /从保险库选择/ }))
  expect(within(drawer).getByText('vault://production/deepseek-prod')).toBeTruthy()
  expect((within(drawer).getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('https://gateway.deepseek.example/v1')

  // 3. 保存前直接点「从接口获取最新模型」-> 实时拉回账号私有模型并标记「账号可用」
  await user.click(within(drawer).getByRole('button', { name: '从接口获取最新模型' }))
  await waitFor(() => expect(discoverPreview).toHaveBeenCalledWith(expect.objectContaining({
    baseUrl: 'https://gateway.deepseek.example/v1',
    vaultItemId: 'deepseek-prod',
  })))
  await within(drawer).findByText('deepseek-custom-private')

  // 勾选最新模型并保存供应商
  await user.click(within(drawer).getByRole('checkbox', { name: '选择 deepseek-custom-private' }))
  await user.click(within(drawer).getByRole('button', { name: '保存供应商' }))
  await waitFor(() => expect(saveUpstream).toHaveBeenCalledWith(expect.objectContaining({
    id: 'deepseek',
    vaultItemId: 'deepseek-prod',
    baseUrl: 'https://gateway.deepseek.example/v1',
    candidateModels: ['deepseek-custom-private'],
  })))
})

test('createApi 完整覆盖最新目录与保险库端点，个人中心弹窗与智能中心均可打开保险库', async () => {
  const calls: { url: string; method: string }[] = []
  const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    calls.push({ url, method })
    if (url === '/auth/csrf') return new Response(JSON.stringify({ headerName: 'X-CSRF-Token', token: 'csrf-1' }), { status: 200 })
    if (url.endsWith(':refresh')) return new Response(JSON.stringify({ source: 'Models.dev', fetchedAt: null, stale: false, refreshed: true, providerCount: 1, modelCount: 1 }), { status: 200 })
    if (url.includes('/provider-catalog?')) return new Response(JSON.stringify({ source: 'Models.dev', fetchedAt: null, stale: false, providerCount: 1, modelCount: 1, providers: [] }), { status: 200 })
    if (url.includes('/provider-catalog/')) return new Response(JSON.stringify({ source: 'Models.dev', fetchedAt: null, stale: false, models: [] }), { status: 200 })
    if (url.endsWith('/upstreams:discover-preview')) return new Response(JSON.stringify({ models: ['m1'], count: 1, fetchedAt: '2026-12-11T00:00:00Z' }), { status: 200 })
    if (url.endsWith('/vault/items')) return method === 'GET'
      ? new Response(JSON.stringify({ items: [sampleVaultItem], summary: { total: 1, byCategory: { 'model-provider': 1 }, byEnvironment: { production: 1 }, linkedUpstreams: 1 } }), { status: 200 })
      : new Response(null, { status: 204 })
    if (url.endsWith('/vault/upstream-options')) return new Response(JSON.stringify([]), { status: 200 })
    if (url.endsWith('/versions')) return new Response(JSON.stringify({ itemId: 'deepseek-prod', currentVersion: 2, revision: 2, versions: [] }), { status: 200 })
    if (url.endsWith(':reveal')) return new Response(JSON.stringify({ id: 'deepseek-prod', version: 2, revealedAt: '2026-12-11T00:00:00Z', values: { API_KEY: 'sk-1' } }), { status: 200 })
    if (url.endsWith(':rollback')) return new Response(null, { status: 204 })
    if (url.includes('/inference/access')) return new Response(JSON.stringify({ permissions: [], upstreams: [] }), { status: 200 })
    if (method === 'GET') return new Response(JSON.stringify({ items: [], unreadCount: 0, rules: [] }), { status: 200 })
    return new Response(null, { status: 204 })
  }) as unknown as typeof fetch

  const client = createApi(fakeFetch)
  await client.directory('deepseek', undefined, true)
  await client.providerCatalog?.(undefined, true)
  await client.refreshProviderCatalog?.()
  await client.discoverPreview?.({ provider: 'openai-compatible', baseUrl: 'https://api.deepseek.com' })
  await client.vaultItems?.()
  await client.vaultUpstreamOptions?.()
  await client.vaultVersions?.('deepseek-prod')
  await client.saveVaultItem?.({
    id: 'ds', name: 'DS', category: 'model-provider', environment: 'production', revision: 0,
    entries: [{ key: 'API_KEY', value: 'sk-1', isSecret: true }],
  }, false)
  await client.saveVaultItem?.({
    id: 'ds', name: 'DS', category: 'model-provider', environment: 'production', revision: 1,
    entries: [{ key: 'API_KEY', isSecret: true, keepExisting: true }],
  }, true)
  await client.rollbackVaultItem?.('deepseek-prod', 1, 2)
  await client.revealVaultItem?.('deepseek-prod', 'API_KEY')
  await client.deleteVaultItem?.('deepseek-prod', 2)
  expect(calls.some(c => c.url.includes('refresh=true'))).toBe(true)
  expect(calls.some(c => c.url.endsWith('/upstreams:discover-preview') && c.method === 'POST')).toBe(true)

  // 验证管理端导航与个人中心弹窗双入口
  const integrations: Integrations = {
    revision: 1, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null },
  }
  const loginSettings: LoginMethodSettings = {
    revision: 0,
    methods: (['password', 'wechat', 'sms', 'email', 'sso'] as const).map(id => ({ id, web: true, desktop: false, available: id === 'password', reason: null })),
    sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' },
    terms: { serviceUrl: null, privacyUrl: null },
  }
  const appApi = {
    ...client,
    session: vi.fn(async () => ({ subject: 'operator', displayName: '管理员' })),
    catalog: vi.fn(async () => ({ upstreams: [], models: [] })),
    integrations: vi.fn(async () => integrations),
    loginMethods: vi.fn(async () => loginSettings),
    consoleAccess: vi.fn(async () => ({
      allowed: true,
      hasConsoleMenus: true,
      isPlatform: true,
      isAdministrator: true,
      workspaceName: '平台管理',
      consoleMenuIds: [],
      authorizedApps: [{
        code: 'compute_inference',
        name: '算力与推理',
        kind: 'official' as const,
        icon: 'bi:gpu-card',
        entryUrl: '/admin/?app=compute_inference&section=models',
        description: '',
        deliveryMode: 'builtin_plugin' as const,
        openMode: 'embed_menu' as const,
      }],
    })),
  }
  const host = await createConsoleHost(appApi)
  const user = userEvent.setup()
  render(<App host={host} api={appApi} />)
  await screen.findByRole('heading', { name: '你好，管理员' })

  // 入口 1：算力与推理侧栏导航 -> 保险库
  await user.click(screen.getByRole('button', { name: '算力与推理' }))
  const nav = screen.getByRole('navigation', { name: '管理端导航' })
  await user.click(within(nav).getByRole('link', { name: '保险库' }))
  await screen.findByRole('heading', { name: '保险库' })
  expect(location.search).toBe('?section=vault')

  // 入口 2：顶栏账号菜单 -> 个人中心 · 保险库（呼应截图 2 个人设置侧栏保险库）
  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '个人中心 · 保险库' }))
  const profileModal = await screen.findByRole('dialog', { name: '个人中心 · 保险库' })
  expect(within(profileModal).getByRole('heading', { name: '个人中心 · 保险库' })).toBeTruthy()
  await within(profileModal).findByText('DeepSeek 生产密钥组')

  host.dispose()
})

test('新版统一模型网关只接管已授权的内置菜单，旧部署保持原有归属', async () => {
  const api = createApi()
  const host = await createConsoleHost(api)
  try {
    const pages = host.pages.list()
    const codes = ['inference.models', 'inference.playground', 'inference.vault', 'inference.usage',
      'inference.limits', 'intel.analytics', 'intel.quotas']
    const menus = codes.map((code, sortOrder) => ({
      id: code, code, parentId: null, type: 1, name: code, icon: '', sortOrder, hidden: code === 'inference.vault',
    }))
    const gateway = {
      code: 'ai_gateway', name: '统一模型网关', kind: 'official' as const, icon: 'bi:boxes', description: '',
      entryUrl: '/admin/?app=ai_gateway&section=models', deliveryMode: 'builtin_plugin' as const, menus,
    }
    const mapped = assignGatewayMenus(pages, [gateway])
    expect(mapped.filter(page => page.appCode === gateway.code).map(p => p.menuCode).sort()).toEqual([...codes].sort())
    expect(mapped.find(p => p.id === 'inference-overview')?.appCode).toBe('compute_inference')
    expect(mapped.find(p => p.id === 'vault')?.Component).toBe(pages.find(p => p.id === 'vault')?.Component)
    expect(pages.find(p => p.id === 'vault')?.appCode).toBe('compute_inference')
    for (const app of [{ ...gateway, enabled: false }, { ...gateway, menus: [] },
      { ...gateway, deliveryMode: 'remote_plugin' as const }, { ...gateway, code: 'other' }]) {
      expect(assignGatewayMenus(pages, [app])).toBe(pages)
    }
    expect(defaultPluginRouteForApp('ai_gateway')).toBe('models')
    expect(defaultPluginRouteForApp('compute_inference')).toBe('models')
    expect(defaultPluginRouteForApp('compute_inference', '/admin/?app=compute_inference&section=inference-overview')).toBe('inference-overview')
    expect(defaultPluginRouteForApp('compute_inference', 'https://example.org/admin/?section=users')).toBe('models')
    const runtime = {
      ...api,
      session: async () => ({ subject: 'operator', displayName: '管理员' }),
      catalog: async () => ({ upstreams: [], models: [] }),
      consoleAccess: async () => ({
        allowed: true, isPlatform: true, isAdministrator: true, hasConsoleMenus: true, consoleMenuIds: [], authorizedApps: [gateway],
      }),
    }
    render(<App host={host} api={runtime} />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '统一模型网关' }))
    expect(screen.queryByRole('link', { name: '保险库' })).toBeNull()
    await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
    const menu = await screen.findByRole('menu')
    expect(within(menu).queryByRole('menuitem', { name: '个人中心 · 保险库' })).toBeNull()
  } finally { await host.dispose() }
})

test('微信凭据只列出登录类的秘密字段并传递引用，不读取明文或显示普通字段', async () => {
  const api = { ...createApi(), vaultItems: vi.fn(async () => ({
    items: [sampleVaultItem, sampleLoginVaultItem],
    summary: { total: 2, byCategory: {}, byEnvironment: {}, linkedUpstreams: 1 },
  })), revealVaultItem: vi.fn() }
  const onChange = vi.fn()
  const user = userEvent.setup()
  render(<VaultReferencePicker api={api} category="login-credential" value="" onChange={onChange} />)
  await waitFor(() => expect(screen.getByRole('combobox')).toHaveProperty('disabled', false))
  await user.click(screen.getByRole('combobox'))
  const option = await screen.findByRole('option', { name: /paypal.com · PASSWORD/ })
  expect(screen.queryByText(/USERNAME|API_KEY|ops@example.com/)).toBeNull()
  await user.click(option)
  expect(onChange).toHaveBeenCalledWith('secretRef://platform/vault/service-account#PASSWORD')
  expect(api.revealVaultItem).not.toHaveBeenCalled()
})
