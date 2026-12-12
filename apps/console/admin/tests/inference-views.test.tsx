// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { makeInferencePage } from '../../../../platform/apps/compute-inference/src/inference/index'
import { OverviewView, MonitoringView } from '../../../../platform/apps/compute-inference/src/inference/views'
import { ComputeView } from '../../../../platform/apps/compute-inference/src/inference/compute'
import { FilesView } from '../../../../platform/apps/compute-inference/src/inference/analysis'
import { UsageView } from '../../../../platform/apps/compute-inference/src/inference/usage'
import { TimeSeriesChart, VramEstimate } from '../../../../platform/apps/compute-inference/src/inference/charts'
import { CopyButton, MemoryBar, ResourceTable } from '../../../../platform/apps/compute-inference/src/inference/ui'
import type { InferenceApi, Metrics } from '@jx/compute-inference'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
const emptyRows = { items: [] }
const node = { uuid: 'node-1', name: '机房节点', hostname: 'worker-host', state: 'online', scheduling: 'schedulable', gpu_driver: 'driver-1', framework: 'cuda', framework_version: '13.2', gpu_count: 1 }
const card = { uuid: 'gpu-1', name: 'RTX 3090', node_uuid: node.uuid, node_name: node.name, index: 0, schedulable: true, memory_total_bytes: 24 * 1024 ** 3, allocated_bytes: 12 * 1024 ** 3, foreign_bytes: 2 * 1024 ** 3, available_bytes: 10 * 1024 ** 3, load: { utilization_pct: 25, memory_used_bytes: 14 * 1024 ** 3, temperature_c: 48, power_watts: 110 }, health_status: 'OK' }
const deployment = { id: 1, name: '服务甲', servedName: 'route-a', state: 'running', health: 'healthy', desiredReplicas: 1, readyReplicas: 1, engine: 'vllm' }
const series = { labels: { deployment: '1' }, points: [[1796976000000, 1], [1796976060000, 2], [1796976120000, 3]] as [number, number][] }
const metrics: Metrics = { monitor: { stale: false, as_of: 1796976120000, signals: [{ key: 'token_rate', collected: true, value: 12 }] }, distribution: { input_output: [{ x: 0, y: 1, n: 2 }] }, running: { items: [series] }, kv: { items: [{ ...series, points: [[1796976000000, .5]] }] }, gpuUtilization: { items: [series] }, gpuMemory: { items: [series] }, latency: { items: [series] } }
const baseApi = () => ({
  access: vi.fn().mockResolvedValue({ permissions: ['compute:read', 'compute:manage', 'deployment:read', 'deployment:write', 'usage:read', 'trace:read', 'model-file:read', 'model-file:write'].map(name => 'kun.model-gateway:' + name), upstreams: [{ id: 'test', label: '测试推理上游' }] }),
  overview: vi.fn().mockResolvedValue({ nodes: { items: [node] }, accelerators: { items: [card] }, deployments: [deployment] }),
  metrics: vi.fn().mockResolvedValue(metrics),
  deployments: vi.fn().mockResolvedValue([deployment]),
  nodes: vi.fn().mockResolvedValue({ items: [node] }),
  accelerators: vi.fn().mockResolvedValue({ items: [card] }),
  setScheduling: vi.fn().mockResolvedValue(undefined),
  files: vi.fn().mockResolvedValue({ items: [{ model: { id: 1, name: 'Qwen 模型', source: 'modelscope', source_id: 'Qwen/example', context_length: 8192, input_modalities: ['text'], weight_gib: 2 } }] }),
  file: vi.fn().mockResolvedValue({ model: { id: 1, name: 'Qwen 模型' }, nodes: [{ node_uuid: 'node-1', node_name: node.name, state: 'downloading', progress: .5, size_bytes: 1024 }] }),
  usage: vi.fn().mockResolvedValue({ items: [{ id: '模型甲', requests: 3, inputTokens: 90, outputTokens: 28, credits: .05 }] }),
  reconciledUsage: vi.fn().mockResolvedValue({ rows: [{ servedName: 'route-a', kun: { requests: 3, inputTokens: 90, outputTokens: 28 }, gpuWorks: { requests: 3, inputTokens: 90, outputTokens: 28 } }] }),
  receipts: vi.fn().mockResolvedValue(emptyRows),
}) as unknown as InferenceApi
const props = (api = baseApi()) => ({ api, upstream: 'test', upstreamLabel: '测试推理上游', allowed: () => true, onAccessError: vi.fn(), navigate: vi.fn() })

test('概览完整展示节点、GPU、显存、服务与黄金信号，外壳刷新会重读子视图', async () => {
  const api = baseApi()
  const Page = makeInferencePage(api, '概览', 'compute:read', OverviewView)
  const navigate = vi.fn()
  const user = userEvent.setup()
  render(<Page route="inference-overview" navigate={navigate} onAccessError={vi.fn()} />)
  expect(await screen.findByText('GPUWorks 控制面在线')).toBeTruthy()
  expect(await screen.findByText('route-a')).toBeTruthy()
  expect(screen.getByText('RTX 3090')).toBeTruthy()
  expect(screen.getByRole('progressbar', { name: '平均 GPU 利用率' }).getAttribute('aria-valuenow')).toBe('25')
  expect(screen.getAllByRole('button', { name: '刷新' })).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: '刷新' }))
  await waitFor(() => expect(api.overview).toHaveBeenCalledTimes(2))
  await user.click(screen.getByRole('button', { name: '查看实时监控' }))
  expect(navigate).toHaveBeenCalledWith('inference-monitor')
})

test('监控支持时间与服务过滤、可悬停图表以及显存预检构成', async () => {
  const user = userEvent.setup()
  const viewProps = props()
  const view = render(<MonitoringView {...viewProps} />)
  expect(await screen.findByRole('img', { name: '首字延迟 P95（ms）时序图' })).toBeTruthy()
  await user.click(screen.getByRole('tab', { name: '6 小时' }))
  await waitFor(() => expect(viewProps.api.metrics).toHaveBeenLastCalledWith('test', '6h', expect.any(AbortSignal)))
  await user.click(screen.getByRole('combobox', { name: '部署服务' }))
  await user.click(await screen.findByRole('option', { name: '服务甲' }))
  fireEvent.mouseMove(screen.getByRole('img', { name: '并发请求时序图' }), { clientX: 100 })
  expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  view.rerender(<VramEstimate report={{ ok: true, breakdown: { weight_bytes: 1024 ** 3, kv_pool_bytes: 2 * 1024 ** 3, reserve_bytes: 1024 ** 3, per_gpu_bytes: 4 * 1024 ** 3, capacity_bytes: 8 * 1024 ** 3 } }} />)
  expect(screen.getByRole('img', { name: '显存预检构成' })).toBeTruthy()
  expect(screen.getByText('KV Cache')).toBeTruthy()
  expect(screen.getByText(/单卡估算 4 GiB.*显卡容量 8 GiB/)).toBeTruthy()
})

test('节点调度必须确认，加速卡表展示温度功耗及语义显存条', async () => {
  const user = userEvent.setup()
  const viewProps = props()
  render(<ComputeView {...viewProps} />)
  expect(await screen.findByText('worker-host')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '停止调度' }))
  expect(viewProps.api.setScheduling).not.toHaveBeenCalled()
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '确认停止调度' }))
  await waitFor(() => expect(viewProps.api.setScheduling).toHaveBeenCalledWith('test', node.uuid, true))
  await user.click(screen.getByRole('tab', { name: '物理加速卡' }))
  expect(await screen.findByText('48 °C')).toBeTruthy()
  expect(screen.getByRole('img', { name: /平台分配 12 GiB.*外部占用 2 GiB/ })).toBeTruthy()
  await user.type(screen.getByRole('textbox', { name: '搜索计算资源' }), '不存在')
  expect((await screen.findAllByText('暂无匹配的物理加速卡')).length).toBeGreaterThan(0)
})

test('模型文件在列表和卡片之间切换，副本通过抽屉展示进度', async () => {
  const user = userEvent.setup()
  render(<FilesView {...props()} />)
  expect(await screen.findByText('8,192 Token')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '卡片视图' }))
  expect(screen.getByRole('button', { name: '卡片视图' }).getAttribute('aria-pressed')).toBe('true')
  await user.click(screen.getByRole('button', { name: '查看副本' }))
  const drawer = within(await screen.findByRole('dialog', { name: '节点副本 · Qwen 模型' }))
  expect(await drawer.findByRole('progressbar', { name: '机房节点模型副本进度' })).toBeTruthy()
  expect(drawer.getByText('50%')).toBeTruthy()
  await user.click(drawer.getByRole('button', { name: '关闭副本详情' }))
  await user.click(screen.getByRole('button', { name: '列表视图' }))
  await user.click(screen.getByRole('combobox', { name: '模型来源' }))
  await user.click(await screen.findByRole('option', { name: 'Hugging Face' }))
  expect((await screen.findAllByText('暂无匹配的模型文件')).length).toBeGreaterThan(0)
})

test('用量日期使用中文日历，对账显示双端结果并能导出 CSV', async () => {
  const user = userEvent.setup()
  const objectUrl = vi.fn().mockReturnValue('blob:test')
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: objectUrl, revokeObjectURL: vi.fn() }))
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  render(<UsageView {...props()} />)
  expect(await screen.findByText('一致')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: /统计日期/ }))
  expect(screen.queryByRole('grid')).toBeTruthy()
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('tab', { name: '按部署对账' }))
  expect(await screen.findByRole('table', { name: '部署用量对账' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '导出 CSV' }))
  expect(objectUrl).toHaveBeenCalledOnce()
  expect(click).toHaveBeenCalledOnce()
  vi.unstubAllGlobals()
})

test('弹窗内选择器支持键盘切换和独立关闭弹层', async () => {
  const user = userEvent.setup()
  const api = baseApi()
  api.fileNodes = vi.fn().mockResolvedValue({ items: [node] })
  render(<FilesView {...props(api)} />)
  await user.click(await screen.findByRole('button', { name: '下载模型' }))
  const dialog = within(await screen.findByRole('dialog', { name: '下载模型' }))
  const select = await dialog.findByRole('combobox', { name: '模型仓库' })
  await user.click(select)
  await screen.findByRole('option', { name: 'ModelScope' })
  await user.keyboard('{ArrowDown}{End}')
  await waitFor(() => expect(document.activeElement?.textContent).toContain('ModelScope'))
  await user.keyboard('{Enter}')
  await waitFor(() => expect(select.textContent).toContain('ModelScope'))
  select.focus()
  await user.keyboard('{ArrowDown}')
  const popup = await screen.findByRole('listbox')
  expect(screen.getByRole('dialog', { name: '下载模型' }).contains(popup)).toBe(true)
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByRole('dialog', { name: '下载模型' })).toBeTruthy()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '下载模型' })).toBeNull())
})

test('资源表格排序分页和复制反馈可操作，缺失采样不画虚假零值', async () => {
  const user = userEvent.setup()
  const rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i), name: '资源' + i, size: i }))
  const view = render(<ResourceTable title="分页资源" rows={rows} getRowId={row => row.id} columns={[{ id: 'name', title: '名称', sortable: true }, { id: 'size', title: '大小', sortable: true }]} />)
  await user.click(screen.getByRole('button', { name: '下一页' }))
  expect(screen.getByText('资源10')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: /名称/ }))
  expect(screen.getByText('资源0')).toBeTruthy()
  view.rerender(<><CopyButton value="example-route" /><MemoryBar total={0} allocated={10} /><TimeSeriesChart title="缺失指标" series={[{ points: [[1, null]] }]} /></>)
  expect(screen.getByText('此时间范围暂无采样')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '复制' }))
  expect(await screen.findByText('已复制')).toBeTruthy()
})
