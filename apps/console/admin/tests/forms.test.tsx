// @vitest-environment jsdom
import { useState } from 'react'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ModelForm, ProviderForm, type Preset } from '@jx/compute-inference'
import type { ConsoleApi, Directory, Model, Upstream } from '../src/api'

afterEach(cleanup)

const supplier: Upstream = {
  id: 'deepseek',
  label: 'DeepSeek',
  provider: 'openai-compatible',
  baseUrl: 'https://api.deepseek.com',
  credentialRef: null,
  connectionMode: 'public',
  active: null,
  reviewed: true,
  revision: 1,
  health: 'unknown',
  checkedAt: null,
  discovered: [],
}

const directory: Directory = {
  source: 'models.dev',
  stale: false,
  fetchedAt: null,
  models: [
    {
      id: 'remote-a',
      name: '模型甲',
      limit: { context: 8192 },
      modalities: { input: ['text', 'image'], output: ['text'] },
      cost: { input: 2, output: 8, cache_read: 0.035 },
    },
  ],
}

function AddForm({
  readDirectory,
  save,
  models,
}: {
  readDirectory: ConsoleApi['directory']
  save: Parameters<typeof ProviderForm>[0]['save']
  models?: Model[]
}) {
  const [preset, choose] = useState<Preset>()
  return <ProviderForm busy={false} models={models} preset={preset} choose={choose} readDirectory={readDirectory} save={save} close={vi.fn()} />
}

test('选择供应商显示预设地址，支持在线填写多组 API Key，勾选模型保存时自动登记并上线', async () => {
  const user = userEvent.setup(), save = vi.fn()
  const read = vi.fn(async () => ({ ...directory, baseUrl: 'https://api.example.test/v1' }))
  render(<AddForm readDirectory={read} save={save} />)
  await user.type(screen.getByRole('searchbox', { name: '搜索供应商' }), 'deepseek')
  await user.click(screen.getByRole('button', { name: /DeepSeek/ }))
  await user.click(await screen.findByRole('checkbox', { name: /remote-a/ }))
  expect(read).toHaveBeenCalledWith('deepseek', expect.any(AbortSignal))
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('https://api.deepseek.com')

  await user.clear(screen.getByLabelText('密钥名称 1'))
  await user.type(screen.getByLabelText('密钥名称 1'), '主密钥')
  await user.type(screen.getByLabelText('API Key 1'), 'sk-primary-1111')
  await user.click(screen.getByRole('button', { name: '添加密钥' }))
  await user.clear(screen.getByLabelText('密钥名称 2'))
  await user.type(screen.getByLabelText('密钥名称 2'), '备用密钥')
  await user.type(screen.getByLabelText('API Key 2'), 'sk-backup-2222')

  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    id: 'deepseek',
    catalogId: 'deepseek',
    label: 'DeepSeek',
    provider: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com',
    credentialRef: null,
    connectionMode: 'public',
    apiKeys: [
      { name: '主密钥', apiKey: 'sk-primary-1111' },
      { name: '备用密钥', apiKey: 'sk-backup-2222' },
    ],
    revision: 0,
    candidateModels: ['remote-a'],
    configuredModels: [
      expect.objectContaining({
        name: 'remote-a',
        remoteName: 'remote-a',
        upstreamId: 'deepseek',
        allTenants: true,
        tenants: [],
        enabled: true,
        capabilities: expect.objectContaining({
          input: ['text', 'image'],
          output: ['text'],
          contextTokens: 8192,
          streaming: true,
          credits: expect.objectContaining({
            mode: 'unified',
            unified: { input: 2, output: 8, cache: 0.035 },
          }),
        }),
      }),
    ],
  }))
})

test('支持切换为部署挂载凭据引用模式，跨供应商同名远端模型自动消歧工作区模型 ID', async () => {
  const user = userEvent.setup(), save = vi.fn()
  const existingModels: Model[] = [{
    name: 'remote-a',
    label: '已有同名模型',
    upstreamId: 'other-provider',
    remoteName: 'remote-a',
    kind: 'chat',
    capacity: 4096,
    allTenants: true,
    tenants: [],
    enabled: true,
    revision: 1,
  }]
  render(<AddForm readDirectory={async () => directory} models={existingModels} save={save} />)
  await user.click(screen.getByRole('button', { name: /DeepSeek/ }))
  await user.click(await screen.findByRole('checkbox', { name: /remote-a/ }))
  await user.click(screen.getByRole('button', { name: '改用部署凭据引用' }))
  await user.type(screen.getByLabelText('凭据引用'), 'secretRef://platform/models/test')
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    credentialRef: 'secretRef://platform/models/test',
    configuredModels: [
      expect.objectContaining({
        name: 'deepseek-remote-a',
        enabled: false,
      }),
    ],
  }))
})

test('连续切换供应商立即更新地址，前一个目录晚到不能覆盖当前表单', async () => {
  const user = userEvent.setup()
  const pending: Record<string, (directory: Directory) => void> = {}
  const read = vi.fn<ConsoleApi['directory']>(id => new Promise(resolve => { pending[id] = resolve }))
  render(<AddForm readDirectory={read} save={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: /DeepSeek/ }))
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('https://api.deepseek.com')
  await user.click(screen.getByRole('button', { name: '重新选择' }))
  await user.click(screen.getByRole('button', { name: /OpenRouter/ }))
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('https://openrouter.ai/api/v1')
  await act(async () => pending.deepseek!({ ...directory, baseUrl: 'https://previous.example/v1' }))
  expect(screen.queryByRole('checkbox', { name: /remote-a/ })).toBeNull()
  await act(async () => pending.openrouter!({ ...directory, baseUrl: 'https://catalog.example/anthropic/v1', models: [{ id: 'router-model' }] }))
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('https://openrouter.ai/api/v1')
  expect(screen.getByRole('checkbox', { name: '选择 router-model' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '重新选择' }))
  await user.click(screen.getByRole('button', { name: /自定义兼容服务/ }))
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('')
})

test('编辑连接保留已有地址与已托管密钥摘要，默认地址只能由管理员显式恢复', async () => {
  const user = userEvent.setup(), save = vi.fn()
  const preset = { id: 'minimax-cn', label: 'MiniMax（中国）', group: '国内', icon: 'minimax', url: 'https://api.minimax.cn/v1' }
  const existing: Upstream = {
    ...supplier,
    id: 'enterprise',
    catalogId: preset.id,
    baseUrl: 'https://proxy.example/v1',
    candidateModels: ['kept-model'],
    hasApiKey: true,
    apiKeys: [{ id: 'key-existing1', name: '生产密钥', maskedKey: 'sk-••••9999' }],
  }
  render(<ProviderForm item={existing} preset={preset} choose={vi.fn()} readDirectory={async () => ({ ...directory, baseUrl: 'https://catalog.example/v1' })} save={save} close={vi.fn()} busy={false} />)
  await screen.findByRole('checkbox', { name: '选择 remote-a' })
  const url = screen.getByLabelText(/API 基础地址/) as HTMLInputElement
  expect(url.value).toBe(existing.baseUrl)
  expect((screen.getByLabelText('API Key 1') as HTMLInputElement).placeholder).toContain('sk-••••9999')
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({
    baseUrl: existing.baseUrl,
    candidateModels: ['kept-model'],
    apiKeys: [{ id: 'key-existing1', name: '生产密钥' }],
  }))
  await user.click(screen.getByRole('button', { name: '使用供应商默认地址' }))
  expect(url.value).toBe(preset.url)
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ baseUrl: preset.url, candidateModels: ['kept-model'] }))
})

test('目录延迟返回时保留手填地址，切换供应商时模型和草稿各自独立', async () => {
  const user = userEvent.setup()
  let finish!: (result: Directory) => void
  const read = vi.fn<ConsoleApi['directory']>().mockImplementation(id => id === 'deepseek' ? new Promise(resolve => { finish = resolve }) :
    Promise.resolve({ ...directory, models: [{ id: 'only-openai' }] }))
  render(<AddForm readDirectory={read} save={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: /DeepSeek/ }))
  const url = screen.getByLabelText(/API 基础地址/) as HTMLInputElement
  expect(url.value).toBe('https://api.deepseek.com')
  await user.clear(url); await user.type(url, 'https://site.example/v1')
  await act(async () => finish({ ...directory, baseUrl: 'https://catalog.example/v1' }))
  expect(url.value).toBe('https://site.example/v1')
  await user.click(screen.getByRole('checkbox', { name: /remote-a/ }))
  await user.click(screen.getByRole('button', { name: '重新选择' }))
  await user.click(screen.getByRole('button', { name: /^OpenAI/ }))
  expect((await screen.findByRole('checkbox', { name: /only-openai/ }) as HTMLInputElement).checked).toBe(false)
  expect(screen.queryByRole('checkbox', { name: /remote-a/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: '重新选择' }))
  await user.click(screen.getByRole('button', { name: /DeepSeek/ }))
  await act(async () => finish(directory))
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe('https://site.example/v1')
  expect((screen.getByRole('checkbox', { name: /remote-a/ }) as HTMLInputElement).checked).toBe(true)
})

test('匠心自托管连接带入同步模型并独立提交 GPUWorks 管理凭据', async () => {
  const user = userEvent.setup(), read = vi.fn(), save = vi.fn()
  const existing: Upstream = { ...supplier, id: 'gpuworks', provider: 'gpuworks', baseUrl: 'https://local.example/v1', discovered: ['site-model'] }
  const preset = { id: 'gpuworks', label: 'Jiangxin-匠心模型服务', group: '自托管', icon: null, url: '' }
  render(<ProviderForm preset={preset} connections={[existing]} choose={vi.fn()} readDirectory={read} save={save} close={vi.fn()} busy={false} />)
  expect((screen.getByLabelText(/API 基础地址/) as HTMLInputElement).value).toBe(existing.baseUrl)
  expect((screen.getByLabelText('连接编号') as HTMLInputElement).value).toBe('gpuworks-2')
  expect(screen.queryByRole('group', { name: '连接方式' })).toBeNull()
  await user.type(screen.getByLabelText('GPUWorks 管理地址'), 'http://gpuworks.example.test:18800')
  await user.type(screen.getByLabelText('GPUWorks 平台令牌'), 'gwp_fixture-token')
  await user.click(screen.getByRole('checkbox', { name: '选择 site-model' }))
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    provider: 'gpuworks',
    connectionMode: 'internal',
    managementBaseUrl: 'http://gpuworks.example.test:18800',
    managementToken: 'gwp_fixture-token',
    baseUrl: existing.baseUrl,
    candidateModels: ['site-model'],
  }))
  expect(read).not.toHaveBeenCalled()
})

test('编辑 GPUWorks 供应商仅显示已存管理令牌的掩码，留空时保持已有绑定', async () => {
  const user = userEvent.setup(), save = vi.fn()
  const item: Upstream = {
    ...supplier, id: 'gpuworks', provider: 'gpuworks',
    managementBaseUrl: 'http://gpuworks.example.test:18800', managementTokenMask: 'gw••••1234',
  }
  const preset = { id: 'gpuworks', label: 'Jiangxin-匠心模型服务', group: '自托管', icon: null, url: '' }
  render(<ProviderForm item={item} preset={preset} choose={vi.fn()} readDirectory={vi.fn()} save={save} close={vi.fn()} busy={false} />)
  expect((screen.getByLabelText('GPUWorks 管理地址') as HTMLInputElement).value).toBe(item.managementBaseUrl)
  const token = screen.getByLabelText('GPUWorks 平台令牌') as HTMLInputElement
  expect(token.value).toBe('')
  expect(token.placeholder).toContain('gw••••1234')
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save.mock.calls[0]?.[0]).not.toHaveProperty('managementToken')
  expect(save.mock.calls[0]?.[0]).not.toHaveProperty('managementBaseUrl')
})

test('多选模态下拉、核心能力开关与采用参考配置协同工作，新建模型默认向全部租户开放并上线', async () => {
  const user = userEvent.setup(), save = vi.fn()
  render(
    <ModelForm
      busy={false}
      supplier={supplier}
      row={{
        remote: 'model-a',
        reference: {
          id: 'model-a',
          limit: { context: 4096, output: 1024 },
          modalities: { input: ['text'], output: ['text'] },
          toolCalling: true,
        },
      }}
      close={vi.fn()}
      save={save}
    />,
  )
  await user.clear(screen.getByLabelText('上下文窗口'))
  await user.type(screen.getByLabelText('上下文窗口'), '8192')
  await user.click(screen.getByRole('button', { name: '采用参考配置' }))

  // 打开输入模态下拉并多选图片模态
  await user.click(screen.getByRole('button', { name: '输入模态（Input Modality）' }))
  await user.click(screen.getByRole('checkbox', { name: '图片 (Image)' }))

  await user.click(screen.getByRole('button', { name: '保存模型配置' }))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    name: 'model-a',
    upstreamId: 'deepseek',
    allTenants: true,
    tenants: [],
    enabled: true,
    capacity: 4096,
    capabilities: expect.objectContaining({
      input: ['text', 'image'],
      contextTokens: 4096,
      maxOutputTokens: 1024,
      toolCalling: true,
    }),
  }))
})

test('三位小数 Credit 倍率和 TPM 随模型保存，超额倍率或四位小数不会提交', async () => {
  const user = userEvent.setup(), save = vi.fn()
  render(
    <ModelForm
      busy={false}
      supplier={supplier}
      row={{
        remote: 'model-a',
        reference: {
          id: 'model-a',
          limit: { context: 4096 },
          modalities: { input: ['text'], output: ['text'] },
          cost: { input: 2, output: 8, cache_read: 0.035 },
        },
      }}
      close={vi.fn()}
      save={save}
    />,
  )
  await user.type(screen.getByLabelText('统一输入 Token'), '12.125')
  await user.type(screen.getByLabelText('TPM（百万 Token / 分钟）'), '1.5')
  await user.click(screen.getByRole('button', { name: '填入参考报价' }))
  await user.click(screen.getByRole('button', { name: '保存模型配置' }))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    capabilities: expect.objectContaining({
      tpm: 1.5,
      credits: expect.objectContaining({
        mode: 'unified',
        unified: { input: 2, output: 8, cache: 0.035 },
      }),
    }),
  }))
  save.mockClear()
  await user.clear(screen.getByLabelText('统一输入 Token'))
  await user.type(screen.getByLabelText('统一输入 Token'), '5001')
  await user.click(screen.getByRole('button', { name: '保存模型配置' }))
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('积分倍率')
})

test('编辑供应商时显示已保存的模型配置摘要', async () => {
  const existing = { ...supplier, candidateModels: ['remote-a'] }
  const saved = {
    name: 'model-a',
    label: '模型甲',
    remoteName: 'remote-a',
    upstreamId: 'deepseek',
    kind: 'chat' as const,
    capacity: 8192,
    allTenants: true,
    tenants: [],
    enabled: false,
    revision: 1,
    capabilities: { input: ['text'], credits: { mode: 'unified' as const, unified: { input: 2, output: 8, cache: 0.04 } }, tpm: 4 },
  }
  render(
    <ProviderForm
      item={existing}
      models={[saved]}
      preset={{ id: 'deepseek', label: 'DeepSeek', group: '国内', icon: 'deepseek', url: 'https://api.deepseek.com' }}
      choose={vi.fn()}
      readDirectory={async () => directory}
      save={vi.fn()}
      close={vi.fn()}
      busy={false}
    />,
  )
  const row = await screen.findByRole('row', { name: /remote-a/ })
  expect(within(row).getByText('统一倍率：2 / 8 / 0.04')).toBeTruthy()
  expect(within(row).getByText('4')).toBeTruthy()
  expect(within(row).getByText('已填写')).toBeTruthy()
})

test('添加供应商时批量修改参数随连接一次保存，未指定开放范围时校验提示', async () => {
  const user = userEvent.setup(), save = vi.fn()
  render(<AddForm readDirectory={async () => directory} save={save} />)
  await user.click(screen.getByRole('button', { name: /DeepSeek/ }))
  await user.click(await screen.findByRole('checkbox', { name: /remote-a/ }))
  await user.click(screen.getByRole('button', { name: '批量配置' }))
  await user.click(screen.getByRole('checkbox', { name: 'TPM' }))
  await user.type(screen.getByLabelText('TPM（百万 Token / 分钟）'), '2')
  await user.click(screen.getByRole('button', { name: '应用批量配置' }))
  const configuredRow = screen.getByRole('row', { name: /remote-a/ })
  expect(within(configuredRow).getByText('2')).toBeTruthy()
  expect(within(configuredRow).getByText('已填写')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('开放范围')
  await user.click(screen.getByRole('button', { name: '批量配置' }))
  await user.click(screen.getByRole('checkbox', { name: '开放范围' }))
  await user.click(screen.getByRole('button', { name: '全部租户' }))
  await user.click(screen.getByRole('button', { name: '应用批量配置' }))
  await user.click(screen.getByRole('button', { name: '保存供应商' }))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    id: 'deepseek',
    candidateModels: ['remote-a'],
    configuredModels: [
      expect.objectContaining({
        name: 'remote-a',
        allTenants: true,
        tenants: [],
        enabled: true,
        capabilities: expect.objectContaining({ tpm: 2, contextTokens: 8192 }),
      }),
    ],
  }))
})
