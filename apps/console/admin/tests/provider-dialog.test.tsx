// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { IntegrationCenter, type Integrations } from '@jx/integrations'
import { ModelServicesPage } from '@jx/compute-inference'
import { createApi, type Catalog } from '../src/api'

// jsdom 不排版，量不出弹窗落在哪里。这里把管理端真的样式表放进页面，核对从弹窗/抽屉卡片到滚动区这一串元素各自命中的规则：
// 弹窗卡片以弹窗层为界（max-height: 100%），DSH 的内容区和其中最后的正文能缩（min-height: 0），列表或表单在里面滚。
beforeAll(() => {
  const style = document.createElement('style')
  style.textContent = readFileSync(resolve(dirname(expect.getState().testPath ?? ''), '../src/styles.css'), 'utf8')
  document.head.append(style)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

/** 核对卡片、内容区、正文三层的限高与可缩，返回正文（DSH 弹窗内容区里最后的元素）。 */
function bodyOf(dialog: HTMLElement): HTMLElement {
  expect(getComputedStyle(dialog).maxHeight).toBe('100%')
  const content = dialog.querySelector<HTMLElement>(':scope > .provider-dialog-content')
  expect(content).not.toBeNull()
  expect(getComputedStyle(content!).minHeight).toBe('0px')
  const body = content!.lastElementChild as HTMLElement
  expect(getComputedStyle(body).minHeight).toBe('0px')
  expect(body.contains(within(dialog).getByRole('heading'))).toBe(false)
  return body
}

test('添加供应商默认直接打开侧边配置抽屉，点重新选择进入供应商列表弹窗且列表在视口内独立滚动', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const user = userEvent.setup()
  const catalog: Catalog = { upstreams: [], models: [] }
  render(<ModelServicesPage api={createApi()} catalog={catalog} onCatalog={vi.fn()} onAccessError={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: '添加供应商' }))
  const drawer = await screen.findByRole('dialog', { name: '添加供应商' })
  const drawerForm = drawer.querySelector<HTMLElement>('form.editor-form')
  expect(drawerForm).not.toBeNull()
  expect(getComputedStyle(drawerForm!).minHeight).toBe('0px')
  const drawerScroll = drawerForm!.querySelector<HTMLElement>(':scope > .editor-scroll')
  expect(drawerScroll).not.toBeNull()
  expect(getComputedStyle(drawerScroll!).overflow).toBe('auto')
  expect(drawerScroll!.contains(within(drawerForm!).getByRole('button', { name: '保存供应商' }))).toBe(false)

  await user.click(within(drawer).getByRole('button', { name: '重新选择' }))
  const dialog = await screen.findByRole('dialog', { name: '添加供应商' })
  const picker = bodyOf(dialog).querySelector<HTMLElement>(':scope > .supplier-picker')
  expect(picker).not.toBeNull()
  expect(getComputedStyle(picker!).display).toBe('flex')
  expect(getComputedStyle(picker!).minHeight).toBe('0px')
  const list = picker!.querySelector<HTMLElement>(':scope > .supplier-options')
  expect(list).not.toBeNull()
  expect(getComputedStyle(list!).minHeight).toBe('0px')
  expect(getComputedStyle(list!).overflowY).toBe('auto')
  expect(getComputedStyle(list!).gridAutoRows).toBe('max-content')
  expect(list!.contains(within(dialog).getByRole('searchbox', { name: '搜索供应商' }))).toBe(false)
  const picks = dialog.querySelectorAll('.supplier-pick')
  expect(picks.length).toBeGreaterThan(20)
  expect([...picks].every(pick => list!.contains(pick))).toBe(true)
})

test('集成中心的添加供应商弹窗同样以视口为界：表单在里面滚，底部按钮留在下面', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const user = userEvent.setup()
  const data: Integrations = { revision: 1, templates: [], connections: [], routes: { 'sms-login': null, 'email-register': null, 'email-login': null } }
  render(<IntegrationCenter api={createApi()} data={data} onChange={vi.fn()} onAccessError={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: '添加供应商' }))
  const dialog = await screen.findByRole('dialog', { name: '添加云供应商配置' })
  const form = bodyOf(dialog).querySelector<HTMLElement>(':scope > form.editor-form')
  expect(form).not.toBeNull()
  expect(getComputedStyle(form!).minHeight).toBe('0px')
  const scroll = form!.querySelector<HTMLElement>(':scope > .editor-scroll')
  expect(scroll).not.toBeNull()
  expect(getComputedStyle(scroll!).overflow).toBe('auto')
  expect(scroll!.contains(within(form!).getByRole('button', { name: '保存配置' }))).toBe(false)
})

test('GPUWorks 候选模型显示来源与健康，停止后保留模型和开放状态', () => {
  const base: Catalog = {
    upstreams: [{
      id: 'site-gpu', label: 'Jiangxin-匠心模型服务', provider: 'gpuworks',
      baseUrl: 'https://models.example.test/v1', credentialRef: null, revision: 1,
      active: null, reviewed: true, health: 'healthy', checkedAt: null, discovered: [],
      candidateModels: ['site-qwen'], deploymentSources: [{ deploymentId: 12, servedName: 'site-qwen', health: 'degraded' }],
    }],
    models: [],
  }
  const api = createApi()
  const onCatalog = vi.fn()
  const onAccessError = vi.fn()
  const view = render(<ModelServicesPage api={api} catalog={base} onCatalog={onCatalog} onAccessError={onAccessError} />)
  const row = screen.getByRole('row', { name: /site-qwen/ })
  expect(within(row).getByRole('link', { name: '来自推理部署 #12' }).getAttribute('href')).toContain(
    '?section=inference-deployments&upstream=site-gpu&deployment=12',
  )
  expect(within(row).getByText('未开放')).toBeTruthy()
  expect(within(row).getByText('不可用')).toBeTruthy()

  const registered: Catalog = { ...base, models: [{
    upstreamId: 'site-gpu', name: 'site-qwen', label: '站点模型', remoteName: 'site-qwen',
    kind: 'chat', capacity: 8192, allTenants: true, tenants: [], enabled: true, revision: 1,
  }] }
  view.rerender(<ModelServicesPage api={api} catalog={registered} onCatalog={onCatalog} onAccessError={onAccessError} />)
  const existing = screen.getByRole('row', { name: /站点模型/ })
  expect(within(existing).getByText('已开放')).toBeTruthy()
  expect(within(existing).getByText('不可用')).toBeTruthy()
  expect(onCatalog).not.toHaveBeenCalled()
})
