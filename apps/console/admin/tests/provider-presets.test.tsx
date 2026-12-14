// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Brand, presetFor, providers } from '@jx/compute-inference'
import jiangxinMark from '../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import type { Upstream } from '../src/api'

test('匠心模型服务排在首位，识别旧连接与 GPUWorks并保留模型发布者图标', () => {
  const preset = providers[0]!
  expect(preset).toMatchObject({ id: 'gpuworks', label: 'Jiangxin-匠心模型服务', group: '自托管', url: '' })
  const legacy: Upstream = {
    id: 'factory-gpu', label: '车间推理服务', provider: 'gpustack', baseUrl: 'https://models.example.test/v1',
    credentialRef: null, revision: 3, active: null, reviewed: true, health: 'healthy', checkedAt: null, discovered: [],
  }
  expect(presetFor(legacy)).toBe(preset)
  expect(presetFor({ ...legacy, catalogId: 'gpustack' })).toBe(preset)
  expect(presetFor({ ...legacy, provider: 'gpuworks' })).toBe(preset)

  const view = render(<Brand preset={preset} />)
  expect(view.container.querySelector('img')?.getAttribute('src')).toBe(jiangxinMark)
  view.rerender(<Brand preset={preset} modelId="qwen/deployed" />)
  expect(view.container.querySelector('img')?.getAttribute('src')).toMatch(/\/model-brands\/qwen\.svg$/)
})

test('旧地址仍能识别供应商，新增连接采用更新后的官方地址', () => {
  for (const [oldUrl, expectedUrl] of [
    ['https://api.minimaxi.com/v1', 'https://api.minimax.cn/v1'],
    ['https://api.together.xyz/v1', 'https://api.together.ai/v1'],
  ]) {
    const item: Upstream = {id:'existing',label:'自定义名称',provider:'openai-compatible',baseUrl:oldUrl!,credentialRef:null,
      revision:1,active:null,reviewed:false,health:'unknown',checkedAt:null,discovered:[]}
    expect(presetFor(item).url).toBe(expectedUrl)
    expect(item.baseUrl).toBe(oldUrl)
  }
})
