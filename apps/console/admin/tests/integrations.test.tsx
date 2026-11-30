// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { createApi } from '../src/api'
import { IntegrationCenter } from '../src/integration-center'
import { MailPreview } from '../src/integration-forms'
import type { Integrations } from '../src/integration-types'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('同厂商的账号按用途区分，短信模板选择具体的账号实例', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches:false,addEventListener() {},removeEventListener() {} }))
  const user = userEvent.setup()
  const data: Integrations = { revision:4, templates:[], routes:{'sms-login':null,'email-register':null,'email-login':null}, connections:[
    {id:'a', name:'账号一', kind:'aliyun', usage:'sms', purpose:'生产', port:587},
    {id:'b', name:'账号二', kind:'aliyun', usage:'sms', purpose:'测试', port:587},
    {id:'c', name:'归档账号', kind:'aliyun', usage:'other', purpose:'归档', port:587},
  ] }
  const api = {...createApi(), integrations:vi.fn(async () => data), saveTemplate:vi.fn(async () => {})}
  render(<IntegrationCenter api={api} data={data} onChange={vi.fn()} onAccessError={vi.fn()} />)
  expect(screen.getByText('账号一')).toBeTruthy()
  await user.click(screen.getByRole('tab',{name:'短信服务'}))
  await user.click(screen.getByRole('button',{name:'添加模板'}))
  const form = within(await screen.findByRole('dialog'))
  await user.type(form.getByLabelText('模板名称'),'登录')
  form.getByRole('combobox',{name:'短信供应商配置'}).focus()
  await user.keyboard('{ArrowDown}')
  expect(screen.queryByRole('option',{name:/归档/})).toBeNull()
  await user.click(await screen.findByRole('option',{name:'账号二 · 测试'}))
  await user.type(form.getByLabelText('短信签名'),'测试')
  await user.type(form.getByLabelText('已审核的模板 ID'),'SMS_TEST')
  await user.click(form.getByRole('button',{name:'保存模板'}))
  expect(api.saveTemplate).toHaveBeenCalledWith(expect.objectContaining({connectionId:'b', tokenParameter:'code', templateCode:'SMS_TEST'}),4)
})

test('邮件预览替换示例变量，隔离外部内容和事件处理器', () => {
  render(<MailPreview subject="欢迎 {{ .Email }}" html={'<b>{{ .Token }}</b><img src="https://example.test/tracker"><a onclick="evil()">操作</a><meta http-equiv="refresh" content="0;url=https://example.test">'} />)
  expect(screen.getByText('欢迎 reader@example.com')).toBeTruthy()
  const iframe = screen.getByTitle('邮件正文预览')
  expect(iframe.getAttribute('sandbox')).toBe('')
  const doc = iframe.getAttribute('srcdoc')!
  expect(doc).toContain('<b>482619</b>')
  expect(doc).not.toMatch(/tracker|onclick|http-equiv="refresh"/)
})
