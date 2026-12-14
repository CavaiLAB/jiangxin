// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { permissionName, type Deployment } from '@jx/compute-inference'
import { createConsoleHost } from '../src/host'
import { createApi } from '../src/api'
import { App } from '../src/App'

const all = ['compute:read', 'compute:manage', 'deployment:read', 'deployment:write', 'deployment:retire', 'deployment:logs', 'usage:read', 'model:write', 'model-file:read', 'model-file:write', 'trace:read', 'limit:read', 'limit:write']
const upstream = { id: 'factory-gpu', label: '匠心模型服务' }
const node = '0906d17d2e0d42fc89481b5a7dfbb450'
const deployment = { id: 42, name: '回归部署', servedName: 'fixture-model', desiredReplicas: 1, readyReplicas: 1, state: 'running', health: 'healthy' }

async function chooseOption(user: ReturnType<typeof userEvent.setup>, scope: Pick<typeof screen, 'getByRole'>, label: string, option: string | RegExp) {
  await user.click(scope.getByRole('combobox', { name: label }))
  await user.click(await screen.findByRole('option', { name: option }))
}


afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
  vi.unstubAllGlobals()
})

function fixture(permissions = all.map(name => 'kun.model-gateway:' + name), overviewStatus = 200, denyChat = false) {
  let current: Deployment | undefined
  let starting = false
  const actions: string[] = []
  let quotaReads = 0
  let rules: { scope: string }[] = []
  const provider = '/api/model-gateway/upstreams/factory-gpu'
  const response = (body: unknown, status = 200) => Response.json(body, { status })
  const send: typeof fetch = async (path, init) => {
    const url = String(path)
    if (url === '/auth/session') return response({ subject: 'test-admin', tenantId: null })
    if (url === '/api/models/v1/models') return response({ data: [{ id: 'fixture-model' }] })
    if (url === '/api/models/me/quota') return response({
      enabled: true, period: 'week', resetAt: '2026-12-14T00:00:00+08:00',
      items: [{ group: 'chat', models: ['fixture-model'], usedCredits: ++quotaReads === 1 ? .034 : .05, remainingCredits: .004, low: true }],
    })
    if (url === '/api/models/v1/chat/completions' && init?.method === 'POST') {
      const input = JSON.parse(String(init.body))
      expect(input.model).toBe('fixture-model')
      actions.push('chat:' + input.messages.map((row: { role: string }) => row.role).join(','))
      if (denyChat) return Response.json({ error: { code: 'insufficient_quota' } }, {
        status: 429, headers: { 'X-Quota-Reset': '2026-12-14T00:00:00+08:00' },
      })
      return response({ choices: [{ message: { content: '这是模型回复。' } }] })
    }
    if (url === '/auth/csrf') return response({ headerName: 'X-CSRF-Token', token: 'fixture' })
    if (url === '/api/model-gateway/inference/access') return response({ permissions, upstreams: [upstream] })
    if (url === '/api/model-gateway/limits') return response({ items: rules })
    if (url === '/api/model-gateway/limits/platform' && init?.method === 'PUT') {
      const headers = new Headers(init.headers)
      expect(headers.get('X-CSRF-Token')).toBe('fixture')
      expect(headers.get('Idempotency-Key')).toMatch(/^[a-f0-9-]{36}$/i)
      rules = [{ scope: 'platform', ...JSON.parse(String(init.body)) }]
      return new Response(null, { status: 204 })
    }
    if (url === provider + '/overview') return response(
      overviewStatus === 403 ? { pointer: '#/permissions/kun.model-gateway:compute:read' }
        : { nodes: { items: [] }, accelerators: { items: [] }, deployments: [] },
      overviewStatus,
    )
    if (url === provider + '/model-files') return response({ items: [{
      model: { id: 5, name: '预置权重', source: 'huggingface', source_id: 'Qwen/test' },
      nodes: [],
    }] })
    if (url === provider + '/model-files?modelId=5') return response({
      model: { id: 5, name: '预置权重', source: 'huggingface', source_id: 'Qwen/test' },
      nodes: [{ node_uuid: node, node_name: '测试节点', state: 'registered', size_bytes: 2147483648 }],
    })
    if (url === provider + '/model-files/nodes' || url === provider + '/nodes') {
      return response({ items: [{ uuid: node, name: '测试节点', state: 'online', scheduling: 'schedulable' }] })
    }
    if (url === provider + '/accelerators/gpu-unit/scheduling') return response({
      accelerator: { name: '测试卡', node_name: '测试节点' },
      occupants: [{ instance_uuid: node, deployment_id: 42, deployment_name: '调度中的模型', state: 'running' }],
      externalProcesses: [{ pid: 11, name: '外部推理进程', memory_bytes: 2147483648 }],
    })
    if (url.startsWith('/api/model-gateway/inference/usage?')) return response({
      items: [{ id: 'fixture-model', requests: 1, inputTokens: 7, outputTokens: 4, credits: .000125 }],
    })
    if (url.startsWith('/api/model-gateway/inference/usage/requests?')) return response({
      items: [{ id: 'trace-fixture', at: '2026-12-11T01:00:00Z', servedName: 'fixture-model', upstreamId: upstream.id, requestId: 'r-test', inputTokens: 7, outputTokens: 4 }],
    })
    if (url === '/api/model-gateway/inference/usage/requests/trace-fixture/trace') return response({
      requests: [{ id: 'r-test', trace_id: '关联的追踪编号', ttft_ms: 12, outcome: 'completed' }],
    })
    if (url === provider + '/deployment-models') return response({ items: [{ id: 5, name: 'Qwen3' }] })
    if (url.startsWith(provider + '/templates?')) return response({
      page: 1, pageSize: 50, total: 1,
      items: [{ id: 1, modelId: 'qwen/qwen3', label: 'Qwen3', specs: [{ name: 'cuda', engine: 'vllm', source: 'upstream' }] }],
    })
    if (url === provider + '/accelerators') return response({
      items: [{ uuid: 'gpu-unit', index: 0, name: '测试卡', vendor: 'nvidia', node_uuid: node, node_name: '测试节点', schedulable: true, available_bytes: 8589934592 }],
    })
    if (url === provider + '/deployments/42/scheduling') return response({
      status: { node_names: ['测试节点'] },
      candidates: [{ uuid: node, name: '候选节点', status: 'unmet', detail: '节点标签与部署要求不匹配' }],
    })
    if (url.endsWith('/instances')) return response({ deployment: current, items: current?.readyReplicas ? [{ uuid: node, node_uuid: node, state: 'running', gpu_indexes: [0] }] : [] })
    if (url === provider + '/deployments' && init?.method !== 'POST') {
      const result = response(current ? [current] : [])
      if (starting) { starting = false; current = { ...deployment } }
      return result
    }
    if (init?.method === 'POST' && url.startsWith(provider)) {
      const headers = new Headers(init.headers)
      expect(headers.get('X-CSRF-Token')).toBe('fixture')
      expect(headers.get('Idempotency-Key')).toMatch(/^[a-f0-9-]{36}$/i)
      const payload = JSON.parse(String(init.body))
      if (url.endsWith('/model-files:download')) {
        expect(payload).toMatchObject({ provider: 'huggingface', repository: 'Qwen/new', nodeId: node })
        actions.push('download')
        return response({ modelId: 14 })
      }
      if (url.endsWith('/model-files:register')) {
        expect(payload).toMatchObject({ sourceId: 'Qwen/local', path: '/data/models/local', nodeId: node })
        actions.push('register')
        return response({ modelId: 15 })
      }
      if (url.endsWith(':evaluate')) {
        actions.push('evaluate')
        expect(payload).toMatchObject({ servedName: 'fixture-model', modelId: 5, templateSpec: 'cuda', gpuIndexes: [0], vramLimitMiB: 512 })
        return response({ ok: true, model_weight_bytes: 2147483648 })
      }
      if (url === provider + '/deployments') {
        expect(payload.vramLimitMiB).toBe(512)
        actions.push('deploy')
        current = { ...deployment, state: 'starting', readyReplicas: 0, health: 'degraded' }
        starting = true
        return response({ deploymentId: 42 })
      }
      if (url.endsWith(':scale')) {
        actions.push('replicas:' + payload.replicas)
        current = payload.replicas === 0
          ? { ...deployment, desiredReplicas: 0, readyReplicas: 0, state: 'stopped', health: 'degraded' }
          : { ...deployment }
      }
      if (url.endsWith(':publish')) actions.push('publish')
      if (url.endsWith(':retire')) {
        actions.push(payload.operation)
        current = payload.operation === 'delete' ? undefined : { ...deployment, desiredReplicas: 0, readyReplicas: 0, state: 'stopped', health: 'degraded' }
      }
      return new Response(null, { status: 204 })
    }
    return response({}, 404)
  }
  return { api: createApi(send), actions }
}

test('用同源假接口部署，等待就绪，缩到零、恢复、发布、停止与删除', async () => {
  const prepared = fixture()
  const host = await createConsoleHost(prepared.api)
  try {
    const Page = host.pages.findByRoute('inference-deployments')!.Component
    const user = userEvent.setup()
    render(<Page route="inference-deployments" navigate={vi.fn()} onAccessError={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: '发起部署' }))
    const dialog = await screen.findByRole('dialog', { name: '发起部署' })
    const form = within(dialog)
    await user.type(await form.findByLabelText('部署名称'), '回归部署')
    await user.type(form.getByLabelText('推理路由名'), 'fixture-model')
    await chooseOption(user, form, '模型', 'Qwen3')
    await chooseOption(user, form, '推理模板', 'Qwen3 · cuda')
    await chooseOption(user, form, '部署 GPU', /测试节点 · GPU 0/)
    await user.type(form.getByLabelText('dGPU 显存上限（MiB）'), '512')
    await user.click(form.getByRole('button', { name: '资源预检' }))
    await user.click(await form.findByRole('button', { name: '确认部署' }))
    await screen.findAllByText('启动中')
    await user.click(screen.getByRole('button', { name: '关闭部署详情' }))
    expect(screen.getAllByRole('button', { name: '刷新' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: '刷新' }))
    await screen.findAllByText('运行中')
    await user.click(screen.getByRole('button', { name: '查看详情' }))
    await user.click(screen.getByRole('tab', { name: '调度分析' }))
    expect(await screen.findByText('节点标签与部署要求不匹配')).toBeTruthy()
    expect(screen.getByText('未满足调度条件')).toBeTruthy()
    const copies = await screen.findByRole('spinbutton', { name: '副本数' })
    await user.clear(copies)
    await user.type(copies, '0')
    await user.click(screen.getByRole('button', { name: '调整副本' }))
    await screen.findAllByText('已停止')
    const restored = screen.getByRole('spinbutton', { name: '副本数' })
    await user.clear(restored)
    await user.type(restored, '1')
    await user.click(screen.getByRole('button', { name: '调整副本' }))
    await screen.findAllByText('运行中')
    await user.click(screen.getByRole('button', { name: '发布到模型目录' }))
    await screen.findByText('候选模型已登记，可到「模型服务」配置。')
    await user.click(screen.getByRole('button', { name: '停止' }))
    expect(prepared.actions).not.toContain('stop')
    await user.click(within(screen.getByRole('dialog', { name: /停止部署/ })).getByRole('button', { name: '确认停止' }))
    await screen.findAllByText('已停止')
    await user.click(screen.getByRole('button', { name: '删除' }))
    expect(prepared.actions).not.toContain('delete')
    await user.click(within(screen.getByRole('dialog', { name: /删除部署/ })).getByRole('button', { name: '确认删除' }))
    await screen.findAllByText('暂无匹配的推理服务')
    expect(prepared.actions).toEqual(['evaluate', 'deploy', 'replicas:0', 'replicas:1', 'publish', 'stop', 'delete'])
  } finally { await host.dispose() }
})

test('导航描述符携带权限点，缺少权限不展示菜单，直接访问写明缺哪个权限', async () => {
  const { api } = fixture([])
  const host = await createConsoleHost(api)
  try {
    const pages = host.pages.list().filter(page => page.group === '算力与推理')
    expect(pages).toHaveLength(11)
    expect(pages.find(page => page.id === 'inference-limits')?.permission).toBe(permissionName('limit:read'))
    expect(pages.find(page => page.id === 'inference-deployments')?.permission).toBe(permissionName('deployment:read'))
    history.replaceState(null, '', '/admin/?section=inference-deployments')
    render(<App host={host} api={api} />)
    expect(await screen.findByText('缺少权限 kun.model-gateway:deployment:read')).toBeTruthy()
    expect(screen.queryByRole('link', { name: '推理服务' })).toBeNull()
  } finally { await host.dispose() }
})

test.each([
  [403, '缺少权限 kun.model-gateway:compute:read'],
  [502, '推理服务暂时无法连接，请重试。'],
])('Kun 返回 %s 时保留错误状态', async (status, message) => {
  const { api } = fixture([permissionName('compute:read')], status)
  const host = await createConsoleHost(api)
  try {
    const Page = host.pages.findByRoute('inference-overview')!.Component
    render(<Page route="inference-overview" navigate={vi.fn()} onAccessError={vi.fn()} />)
    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.queryByText('没有需要关注的推理服务。')).toBeNull()
  } finally { await host.dispose() }
})

test('模型文件用 Kun 管理面下载与登记，显示节点副本', async () => {
  const { api, actions } = fixture()
  const host = await createConsoleHost(api)
  const user = userEvent.setup()
  try {
    const Page = host.pages.findByRoute('inference-files')!.Component
    render(<Page route="inference-files" navigate={vi.fn()} onAccessError={vi.fn()} />)
    expect(await screen.findByText('预置权重')).toBeTruthy()
    expect(screen.queryByText('暂无节点副本。')).toBeNull()
    await user.click(screen.getByRole('button', { name: '查看 预置权重 的副本' }))
    const copies = within(await screen.findByRole('dialog', { name: '节点副本 · 预置权重' }))
    expect(await copies.findByText('测试节点')).toBeTruthy()
    expect(copies.getByText('已登记')).toBeTruthy()
    expect(copies.getByText('2 GiB')).toBeTruthy()
    await user.click(copies.getByRole('button', { name: '关闭副本详情' }))
    await user.click(screen.getByRole('button', { name: '下载模型' }))
    const download = within(await screen.findByRole('dialog', { name: '下载模型' }))
    await user.type(await download.findByLabelText('显示名称'), '新增权重')
    await user.type(download.getByLabelText('仓库编号'), 'Qwen/new')
    await chooseOption(user, download, '计算节点', '测试节点')
    await user.click(download.getByRole('button', { name: '提交下载' }))
    await screen.findByText('预置权重')
    await user.click(screen.getByRole('button', { name: '登记现有目录' }))
    const register = within(await screen.findByRole('dialog', { name: '登记现有目录' }))
    await user.type(await register.findByLabelText('显示名称'), '已下载权重')
    await user.type(register.getByLabelText('来源标识'), 'Qwen/local')
    await user.type(register.getByLabelText('节点目录'), '/data/models/local')
    await chooseOption(user, register, '计算节点', '测试节点')
    await user.click(register.getByRole('button', { name: '登记目录' }))
    await screen.findByText('预置权重')
    expect(actions).toEqual(['download', 'register'])
  } finally { await host.dispose() }
})

test('加速卡详情显示调度占用，用量记录跳到此请求的追踪', async () => {
  const { api } = fixture()
  const host = await createConsoleHost(api)
  const user = userEvent.setup()
  try {
    const Compute = host.pages.findByRoute('inference-compute')!.Component
    const view = render(<Compute route="inference-compute" navigate={vi.fn()} onAccessError={vi.fn()} />)
    await user.click(await screen.findByRole('tab', { name: '物理加速卡' }))
    await user.click(await screen.findByRole('button', { name: '详情' }))
    expect(await screen.findByRole('dialog', { name: '加速卡详情' })).toBeTruthy()
    expect(await screen.findByText('调度中的模型')).toBeTruthy()
    expect(await screen.findByText('外部推理进程')).toBeTruthy()
    const Usage = host.pages.findByRoute('inference-usage')!.Component
    view.rerender(<Usage route="inference-usage" navigate={vi.fn()} onAccessError={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: '查看追踪' }))
    expect(await screen.findByText('关联的追踪编号')).toBeTruthy()
  } finally { await host.dispose() }
})

test('试验场的第二条消息通过工作区推理入口发送前一轮对话', async () => {
  const { api, actions } = fixture()
  const host = await createConsoleHost(api)
  const user = userEvent.setup()
  try {
    const descriptor = host.pages.findByRoute('models-playground')!
    expect(descriptor.audience).toBe('workspace')
    const Page = descriptor.Component
    render(<Page route="models-playground" navigate={vi.fn()} onAccessError={vi.fn()} />)
    await user.type(await screen.findByRole('textbox', { name: '消息' }), '第一问')
    await user.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText('这是模型回复。')
    await user.type(screen.getByRole('textbox', { name: '消息' }), '第二问')
    await user.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText('第二问')
    expect(actions).toEqual(['chat:user', 'chat:user,assistant,user'])
  } finally { await host.dispose() }
})

test('用量准确显示小数积分，额度配置提交真实字段', async () => {
  const { api } = fixture()
  const host = await createConsoleHost(api)
  const user = userEvent.setup()
  try {
    const Usage = host.pages.findByRoute('inference-usage')!.Component
    const Limits = host.pages.findByRoute('inference-limits')!.Component
    const props = { navigate: vi.fn(), onAccessError: vi.fn() }
    const view = render(<Usage {...props} route="inference-usage" />)
    expect((await screen.findAllByText('0.000125')).length).toBeGreaterThan(0)
    view.rerender(<Limits {...props} route="inference-limits" />)
    await user.click(await screen.findByRole('button', { name: '配置额度' }))
    await chooseOption(user, screen, '积分拦截', '启用')
    await chooseOption(user, screen, '重置周期', '每月一日')
    await user.type(screen.getByLabelText('成员默认积分'), '8.25')
    await user.click(screen.getByRole('button', { name: '保存额度' }))
    expect(await screen.findByText('8.25')).toBeTruthy()
    expect(screen.getAllByText('每月一日').length).toBeGreaterThan(0)
  } finally { await host.dispose() }
})

test('试验场显示额度低提醒，额度用尽后显示重置时间并重新读取余额', async () => {
  const { api } = fixture(undefined, 200, true)
  const host = await createConsoleHost(api)
  const user = userEvent.setup()
  try {
    const Playground = host.pages.findByRoute('models-playground')!.Component
    render(<Playground route="models-playground" navigate={vi.fn()} onAccessError={vi.fn()} />)
    expect(await screen.findByText(/已用积分 0.034/)).toBeTruthy()
    expect(screen.getByText(/积分余额已不足一成/)).toBeTruthy()
    await user.type(screen.getByRole('textbox', { name: '消息' }), '再试一次')
    await user.click(screen.getByRole('button', { name: '发送' }))
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toMatch(/积分额度已用尽.*12[月/]14.*重置/)
    expect(await screen.findByText(/已用积分 0.05/)).toBeTruthy()
  } finally { await host.dispose() }
})
