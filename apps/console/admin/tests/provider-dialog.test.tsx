// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { IntegrationCenter, type Integrations } from '@jx/integrations'
import { ModelServicesPage } from '@jx/model-services'
import { createApi, type Catalog } from '../src/api'

// jsdom 不排版，量不出弹窗落在哪里。这里把管理端真的样式表放进页面，核对从弹窗卡片到滚动区这一串元素各自命中的规则：
// 卡片以弹窗层为界（max-height: 100%），DSH 的内容区和其中最后的正文能缩（min-height: 0），列表或表单在里面滚。
// 谁去掉了 Modal 的 contentClassName、改了这几条规则，或者 DSH 升级后正文不再是内容区的最后一个元素，这里都会失败。
beforeAll(() => {
  const style = document.createElement('style')
  // jsdom 环境下 import.meta.url 不是 file: 地址，按测试文件自己的路径找样式表。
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
  // 标题在内容区开头的标题栏里，不在会缩的正文里。
  expect(body.contains(within(dialog).getByRole('heading'))).toBe(false)
  return body
}

test('添加供应商的弹窗以视口为界：标题和搜索框留在上面，供应商列表在弹窗里滚', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const user = userEvent.setup()
  const catalog: Catalog = { upstreams: [], models: [] }
  render(<ModelServicesPage api={createApi()} catalog={catalog} onCatalog={vi.fn()} onAccessError={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: '添加供应商' }))
  const dialog = await screen.findByRole('dialog', { name: '添加供应商' })
  const picker = bodyOf(dialog).querySelector<HTMLElement>(':scope > .supplier-picker')
  expect(picker).not.toBeNull()
  expect(getComputedStyle(picker!).display).toBe('flex')
  expect(getComputedStyle(picker!).minHeight).toBe('0px')
  const list = picker!.querySelector<HTMLElement>(':scope > .supplier-options')
  expect(list).not.toBeNull()
  expect(getComputedStyle(list!).minHeight).toBe('0px')
  expect(getComputedStyle(list!).overflowY).toBe('auto')
  // 列表被压矮时行高仍按内容算，换行的名字不溢出按钮。
  expect(getComputedStyle(list!).gridAutoRows).toBe('max-content')
  // 搜索框在列表外面，不跟着滚；供应商按钮都在列表里。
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
