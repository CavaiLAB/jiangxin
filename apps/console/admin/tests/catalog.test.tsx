// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ModelServicesPage } from '@jx/compute-inference'
import { createApi, type Catalog, type Model, type Upstream } from '../src/api'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('供应商内配置模型，开放操作使用当前版本，移除前需确认', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches:false,addEventListener() {},removeEventListener() {} }))
  const user=userEvent.setup()
  const model: Model = {name:'model',label:'模型甲',remoteName:'remote-a',kind:'chat',capacity:4096,upstreamId:'fixture',allTenants:true,tenants:[],enabled:true,revision:7}
  const source: Upstream = {id:'fixture',label:'自托管连接',provider:'openai-compatible',baseUrl:'https://example.test/v1',credentialRef:null,reviewed:true,revision:2,active:null,health:'healthy',checkedAt:null,discovered:[]}
  let catalog: Catalog = {upstreams:[source],models:[model]}
  const api = {...createApi(),catalog:async () => catalog,
    publish:vi.fn(async (m:Model) => {catalog={...catalog,models:[{...m,enabled:false,revision:8}]}}),
    remove:vi.fn(async () => {catalog={...catalog,models:[]}})}
  function Page() { const [v,set]=useState(catalog); return <ModelServicesPage api={api} catalog={v} onCatalog={set} onAccessError={vi.fn()} /> }
  render(<Page />)
  await user.click(screen.getByRole('button',{name:'配置'}))
  const sheet=await screen.findByRole('dialog',{name:/配置模型 · remote-a/})
  expect(within(sheet).getByLabelText('显示名称')).toBeTruthy()
  await user.click(within(sheet).getByRole('button',{name:'取消'}))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const more=screen.getByRole('button',{name:'remote-a 操作'})
  more.focus(); await user.keyboard('{Enter}')
  await user.click(await screen.findByRole('menuitem',{name:'下线模型'}))
  await screen.findByText('模型已下线。')
  expect(api.publish).toHaveBeenCalledWith(model)
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  more.focus(); await user.keyboard('{Enter}')
  await user.click(await screen.findByRole('menuitem',{name:'移除模型'}))
  const dialog=await screen.findByRole('dialog',{name:'确认移除'})
  expect(api.remove).not.toHaveBeenCalled()
  await user.click(within(dialog).getByRole('button',{name:'确认移除'}))
  await waitFor(() => expect(api.remove).toHaveBeenCalledWith('models','model',8))
  expect(screen.queryByRole('button',{name:'remote-a 操作'})).toBeNull()
})
