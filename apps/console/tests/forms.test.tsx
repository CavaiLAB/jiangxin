// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ModelForm, UpstreamForm } from '../src/Forms'
import type { Upstream } from '../src/api'

afterEach(cleanup)

const source: Upstream = {
  id: 'test-api', label: '测试上游', provider: 'openai-compatible', baseUrl: 'https://models.example.test/v1',
  credentialRef: null, revision: 1, active: null, reviewed: false, health: 'unknown', checkedAt: null, discovered: ['chat-small'],
}

test('上游选择器向保存接口提交协议值', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  render(<UpstreamForm busy={false} save={save} close={vi.fn()} />)
  await user.type(screen.getByLabelText('显示名称'), '测试上游')
  await user.type(screen.getByLabelText('上游编号'), 'test-api')
  await user.type(screen.getByLabelText('API 基础地址'), source.baseUrl)
  await user.click(screen.getByLabelText('服务类型'))
  await user.click(await screen.findByRole('option', { name: 'GPUStack' }))
  await user.click(screen.getByRole('button', { name: '保存上游' }))
  expect(save).toHaveBeenCalledWith({ id: source.id, label: source.label, provider: 'gpustack', baseUrl: source.baseUrl, credentialRef: null, revision: 0 })
})

test('切换上游清空旧的候选模型，手输模型和指定租户均可保存', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  const tenant = '00000000-0000-4000-8000-000000000011'
  render(<ModelForm upstreams={[source, { ...source, id: 'test-b', label: '第二上游', discovered: ['chat-large'] }]} busy={false} save={save} close={vi.fn()} />)
  await user.type(screen.getByLabelText('显示名称'), '会话模型')
  await user.type(screen.getByLabelText('逻辑模型名'), 'my-chat')
  await user.click(screen.getByLabelText('上游模型 ID'))
  await user.click(await screen.findByRole('option', { name: 'chat-small' }))
  expect((screen.getByLabelText('上游模型 ID') as HTMLInputElement).value).toBe('chat-small')
  await user.click(screen.getByLabelText('上游服务'))
  await user.click(await screen.findByRole('option', { name: '第二上游' }))
  expect((screen.getByLabelText('上游模型 ID') as HTMLInputElement).value).toBe('')
  await user.type(screen.getByLabelText('上游模型 ID'), 'manual-chat')
  await user.keyboard('{Escape}')
  await user.type(screen.getByLabelText('上下文长度（tokens）'), '8192')
  await user.click(screen.getByLabelText('开放范围'))
  await user.click(await screen.findByRole('option', { name: '指定租户' }))
  await user.type(screen.getByLabelText('租户 UUID'), tenant)
  await user.click(screen.getByRole('button', { name: '保存模型' }))
  expect(save).toHaveBeenCalledWith({
    name: 'my-chat', label: '会话模型', upstreamId: 'test-b', remoteName: 'manual-chat', kind: 'chat',
    capacity: 8192, allTenants: false, tenants: [tenant], revision: 0,
  })
})
