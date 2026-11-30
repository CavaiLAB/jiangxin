// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import type { Directory } from '../src/api'
import { ProviderModelPicker } from '../src/provider-model-picker'
import { providers } from '../src/providers'

afterEach(cleanup)

const preset = providers.find(p => p.id === 'openrouter')!
const directory: Directory = {
  source: 'models.dev', fetchedAt: '2026-11-20T00:00:00Z', stale: false,
  models: Array.from({ length: 7 }, (_, i) => ({
    id: 'qwen/chat-' + i, name: '模型 ' + i, modalities: { input: ['text', 'image'], output: ['text'] },
    limit: { context: 65536 }, reasoning: true, toolCalling: true,
  })),
}

test('仅切换本页模型，保留跨页选择，显示参考规格并可按名称或完整 ID 搜索', async () => {
  const user = userEvent.setup()
  function Picker() {
    const [selected, select] = useState(['qwen/chat-6'])
    return <ProviderModelPicker preset={preset} directory={directory} loading={false} retry={vi.fn()} selected={selected} onChange={select} />
  }
  render(<Picker />)
  const row = screen.getByRole('row', { name: /模型 0/ })
  expect(within(row).getByText('qwen/chat-0')).toBeTruthy()
  expect(within(row).getByText('文本、图片')).toBeTruthy()
  expect(within(row).getByText('65,536 tokens')).toBeTruthy()
  expect(within(row).getByText('推理 · 工具调用')).toBeTruthy()
  const all = screen.getByRole<HTMLInputElement>('checkbox', { name: '选中本页模型' })
  await user.click(all)
  expect(all.checked).toBe(true)
  await user.click(screen.getByRole('button', { name: '下一页模型' }))
  expect(all.indeterminate).toBe(true)
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '选择 qwen/chat-6' }).checked).toBe(true)
  await user.click(screen.getByRole('button', { name: '仅看已选' }))
  const search = screen.getByRole('searchbox', { name: '搜索供应商模型' })
  await user.type(search, '模型 5')
  expect(screen.getByText('没有符合条件的已选模型。')).toBeTruthy()
  await user.clear(search)
  await user.type(search, 'QWEN/chat-6')
  expect(screen.getByText('模型 6')).toBeTruthy()
  await user.click(all)
  expect(screen.getByText('没有符合条件的已选模型。')).toBeTruthy()
})

test('自托管使用已同步的模型，手动条目保留完整 ID，阻止回车提交外层表单', async () => {
  const user = userEvent.setup()
  const submit = vi.fn()
  function Picker() {
    const [selected, select] = useState<string[]>([])
    return <form onSubmit={e => { e.preventDefault(); submit() }}>
      <ProviderModelPicker preset={providers[0]!} loading={false} retry={vi.fn()} selected={selected} onChange={select} discovered={['qwen/deployed']} />
    </form>
  }
  render(<Picker />)
  expect(screen.getByText('模型来自本部署的同步结果，也可以手动添加 ID。')).toBeTruthy()
  expect(screen.getByText('部署已同步')).toBeTruthy()
  const manual = screen.getByRole('textbox', { name: '手动输入供应商模型 ID' })
  await user.type(manual, 'invalid ID{Enter}')
  expect(screen.getByRole('alert')).toBeTruthy()
  await user.clear(manual)
  await user.type(manual, '~local/chat-v2:free{Enter}')
  expect(screen.getByRole<HTMLInputElement>('checkbox', {name: '选择 ~local/chat-v2:free'}).checked).toBe(true)
  await user.click(screen.getByRole('checkbox', {name: '选择 ~local/chat-v2:free'}))
  expect(screen.getByRole<HTMLInputElement>('checkbox', {name: '选择 ~local/chat-v2:free'}).checked).toBe(false)
  expect(submit).not.toHaveBeenCalled()
})

test('模型列表显示 Credit 倍率、TPM 和配置状态', () => {
  render(<ProviderModelPicker preset={preset} directory={directory} loading={false} retry={vi.fn()} selected={['qwen/chat-0']} onChange={vi.fn()} onConfigure={vi.fn()}
    configurations={{
      'qwen/chat-0': { credits: { mode:'unified', unified:{ input:2, output:8, cache:0.04 } }, tpm:1.5 },
      'qwen/chat-1': { credits: { mode:'peak', peak:{ input:3, output:12 }, offPeak:{ input:1, output:4 } }, tpm:null },
    }} />)
  const unified = screen.getByRole('row', { name:/模型 0/ })
  expect(within(unified).getByText('统一倍率：2 / 8 / 0.04')).toBeTruthy()
  expect(within(unified).getByText('1.5')).toBeTruthy()
  expect(within(unified).getByText('已填写')).toBeTruthy()
  const peak = screen.getByRole('row', { name:/模型 1/ })
  expect(within(peak).getByText('峰时 3 / 12 / — · 闲时 1 / 4 / —')).toBeTruthy()
  expect(within(peak).getByText('无限制')).toBeTruthy()
  const unconfigured = screen.getByRole('row', { name:/模型 2/ })
  expect(within(unconfigured).getByText('未配置')).toBeTruthy()
  expect(within(unconfigured).getByText('无限制')).toBeTruthy()
})

test('公开目录失败时保留已选条目并提供重试，缓存标注日期', async () => {
  const user = userEvent.setup(), retry = vi.fn()
  const props = { preset, loading: false, retry, selected: ['local/private'], onChange: vi.fn() }
  const view = render(<ProviderModelPicker {...props} error="连接超时。" />)
  expect(screen.getByRole('status').textContent).toContain('连接超时')
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '选择 local/private' }).checked).toBe(true)
  await user.click(screen.getByRole('button', { name: '重试' }))
  expect(retry).toHaveBeenCalledOnce()
  view.rerender(<ProviderModelPicker {...props} directory={{...directory, stale: true}} />)
  expect(screen.getByRole('status').textContent).toMatch(/目录缓存.*2026/)
})
