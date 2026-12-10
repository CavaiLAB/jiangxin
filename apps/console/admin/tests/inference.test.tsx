// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { permissionName, type Deployment } from '@jx/inference'
import { createConsoleHost } from '../src/host'
import { createApi } from '../src/api'
import { App } from '../src/App'

const all = ['compute:read', 'compute:manage', 'deployment:read', 'deployment:write', 'deployment:retire', 'deployment:logs', 'usage:read', 'model:write']
const upstream = { id: 'factory-gpu', label: '匠心模型服务' }
const node = '0906d17d2e0d42fc89481b5a7dfbb450'
const deployment = { id: 42, name: '回归部署', servedName: 'fixture-model', desiredReplicas: 1, readyReplicas: 1, state: 'running', health: 'healthy' }

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
  vi.unstubAllGlobals()
})

function fixture(permissions = all.map(name => 'qian.model-gateway:' + name), overviewStatus = 200) {
  let current: Deployment | undefined
  let starting = false
  const actions: string[] = []
  const provider = '/api/model-gateway/upstreams/factory-gpu'
  const response = (body: unknown, status = 200) => Response.json(body, { status })
  const send: typeof fetch = async (path, init) => {
    const url = String(path)
    if (url === '/auth/session') return response({ subject: 'test-admin', tenantId: null })
    if (url === '/auth/csrf') return response({ headerName: 'X-CSRF-Token', token: 'fixture' })
    if (url === '/api/model-gateway/inference/access') return response({ permissions, upstreams: [upstream] })
    if (url === provider + '/overview') return response(
      overviewStatus === 403 ? { pointer: '#/permissions/qian.model-gateway:compute:read' }
        : { nodes: { items: [] }, accelerators: { items: [] }, deployments: [] },
      overviewStatus,
    )
    if (url === provider + '/deployment-models') return response({ items: [{ id: 5, name: 'Qwen3' }] })
    if (url.startsWith(provider + '/templates?')) return response({
      page: 1, pageSize: 50, total: 1,
      items: [{ id: 1, modelId: 'qwen/qwen3', label: 'Qwen3', specs: [{ name: 'cuda', engine: 'vllm', source: 'upstream' }] }],
    })
    if (url === provider + '/accelerators') return response({
      items: [{ uuid: 'gpu-unit', index: 0, name: '测试卡', node_uuid: node, node_name: '测试节点', schedulable: true, available_bytes: 8589934592 }],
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
      if (url.endsWith(':evaluate')) {
        actions.push('evaluate')
        expect(payload).toMatchObject({ servedName: 'fixture-model', modelId: 5, templateSpec: 'cuda', gpuIndexes: [0] })
        return response({ ok: true, model_weight_bytes: 2147483648 })
      }
      if (url === provider + '/deployments') {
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
    await user.selectOptions(form.getByLabelText('模型'), '5')
    await user.selectOptions(form.getByLabelText('推理模板'), '1:upstream:cuda')
    await user.selectOptions(form.getByLabelText('部署 GPU'), 'gpu-unit')
    await user.click(form.getByRole('button', { name: '评估显存与部署' }))
    await user.click(await form.findByRole('button', { name: '确认部署' }))
    await screen.findByText('启动中')
    await user.click(screen.getByRole('button', { name: '刷新' }))
    await screen.findAllByText('运行中')
    const copies = await screen.findByRole('spinbutton', { name: '副本数' })
    await user.clear(copies)
    await user.type(copies, '0')
    await user.click(screen.getByRole('button', { name: '调整副本' }))
    await screen.findByText('已停止')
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
    await screen.findByText('已停止')
    await user.click(screen.getByRole('button', { name: '删除' }))
    expect(prepared.actions).not.toContain('delete')
    await user.click(within(screen.getByRole('dialog', { name: /删除部署/ })).getByRole('button', { name: '确认删除' }))
    await screen.findByText('暂无推理服务。')
    expect(prepared.actions).toEqual(['evaluate', 'deploy', 'replicas:0', 'replicas:1', 'publish', 'stop', 'delete'])
  } finally { await host.dispose() }
})

test('导航描述符携带权限点，缺少权限不展示菜单，直接访问写明缺哪个权限', async () => {
  const { api } = fixture([])
  const host = await createConsoleHost(api)
  try {
    const pages = host.pages.list().filter(page => page.group === '算力与推理')
    expect(pages).toHaveLength(5)
    expect(pages.find(page => page.id === 'inference-deployments')?.permission).toBe(permissionName('deployment:read'))
    history.replaceState(null, '', '/admin/?section=inference-deployments')
    render(<App host={host} api={api} />)
    expect(await screen.findByText('缺少权限 qian.model-gateway:deployment:read')).toBeTruthy()
    expect(screen.queryByRole('link', { name: '推理服务' })).toBeNull()
  } finally { await host.dispose() }
})

test.each([
  [403, '缺少权限 qian.model-gateway:compute:read'],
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
