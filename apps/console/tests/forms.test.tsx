// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ModelForm, ProviderForm } from '../src/Forms'
import type { Upstream } from '../src/api'

afterEach(cleanup)
const supplier: Upstream = { id:'deepseek',label:'DeepSeek',provider:'openai-compatible',baseUrl:'https://api.deepseek.com',credentialRef:null,
  active:null,reviewed:true,revision:1,health:'unknown',checkedAt:null,discovered:[] }

test('从供应商预设带入兼容地址并保存凭据引用', async () => {
  const user = userEvent.setup(), save=vi.fn()
  render(<ProviderForm busy={false} save={save} close={vi.fn()} />)
  await user.type(screen.getByRole('searchbox',{name:'搜索供应商'}),'deepseek')
  await user.click(screen.getByRole('button',{name:/DeepSeek/}))
  expect((screen.getByLabelText('API 基础地址') as HTMLInputElement).value).toBe('https://api.deepseek.com')
  await user.type(screen.getByLabelText('凭据引用'),'secretRef://platform/models/test')
  await user.click(screen.getByRole('button',{name:'保存供应商'}))
  expect(save).toHaveBeenCalledWith({id:'deepseek',catalogId:'deepseek',label:'DeepSeek',provider:'openai-compatible',baseUrl:'https://api.deepseek.com',credentialRef:'secretRef://platform/models/test',revision:0})
})

test('采用参考配置保留自定义字段，提交模型能力和指定租户', async () => {
  const user = userEvent.setup(), save=vi.fn(), tenant='00000000-0000-4000-8000-000000000011'
  render(<ModelForm busy={false} supplier={supplier} row={{ remote:'model-a', reference:{id:'model-a',limit:{context:4096,output:1024},modalities:{input:['text'],output:['text']},toolCalling:true} }} close={vi.fn()} save={save} />)
  await user.clear(screen.getByLabelText('上下文窗口'))
  await user.type(screen.getByLabelText('上下文窗口'),'8192')
  await user.click(screen.getByRole('button',{name:'采用参考配置'}))
  await user.type(screen.getByLabelText('租户 UUID'),tenant)
  await user.click(screen.getByRole('button',{name:'保存模型配置'}))
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ name:'model-a',upstreamId:'deepseek',allTenants:false,tenants:[tenant],capacity:4096,
    capabilities:expect.objectContaining({input:['text'],contextTokens:4096,maxOutputTokens:1024,toolCalling:true}) }))
})
