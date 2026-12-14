/** 浏览器一半的渲染测试：看板、筛选、几种状态、详情抽屉里的操作、交给 Agent、署名。 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RepoInfo, TaskDetail, TaskList, TaskSummary } from '../src/core/model.ts'
import type { Result, TasksApi } from '../src/client/api.ts'
import type { DevTasksInjected, Memory, Translate } from '../src/client/common.ts'
import { DevTasksPage } from '../src/client/DevTasksPage.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { ReposResponse, TaskResponse } from '../src/shared/protocol.ts'

afterEach(() => { cleanup() })

/** 照 DSH 的做法替换 {名字}。 */
function translator(dict: Record<string, string>): Translate {
  return ((key: string, params?: Record<string, unknown>) => {
    const text = dict[key] ?? key
    return text.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`))
  }) as unknown as Translate
}

const summary = (id: string, status: string, extra: Partial<TaskSummary> = {}): TaskSummary => ({
  id, title: `标题 ${id}`, status, stage: 'MX', area: 'PKG', wave: 10, priority: 'P1', type: 'feature', owner: '',
  estimate: '1d', depends: [], updated: '2026-12-01', acceptance: { done: 0, total: 2 }, ...extra,
})

const detail = (task: TaskSummary, extra: Partial<TaskDetail> = {}): TaskDetail => ({
  ...task,
  refs: ['pm/README.md#3'],
  background: '把这件事做完。',
  acceptanceItems: [
    { index: 0, text: '第一条', checked: false, depth: 0 },
    { index: 1, text: '第二条', checked: true, depth: 0 },
  ],
  log: [{ date: '2026-12-01', actor: 'claude', note: '创建任务' }],
  otherSections: [],
  revision: '0123456789abcdef',
  file: `pm/tasks/${task.id}.md`,
  ...extra,
})

const REPO: RepoInfo = { key: 'ws-1', title: 'jiangxin', hasTasks: true, dialect: 'jiangxin', canCreate: true }

/** 一个假的接口：内存里的任务。 */
function fakeApi(options: { repos?: Result<ReposResponse>; list?: Result<TaskList>; tasks?: TaskSummary[] } = {}) {
  const tasks = options.tasks ?? [
    summary('JX-PKG-001', 'todo', { priority: 'P0' }),
    summary('JX-PKG-002', 'doing', { owner: 'claude' }),
    summary('JX-ADM-001', 'review', { area: 'ADM' }),
    summary('JX-QA-001', 'blocked', { area: 'QA' }),
    summary('JX-PKG-003', 'done'),
  ]
  const details = new Map(tasks.map(task => [task.id, detail(task)]))
  const api: TasksApi = {
    repos: vi.fn(async () => options.repos ?? { ok: true as const, value: { repos: [REPO, { key: 'ws-2', title: 'notes', hasTasks: false }], defaultActor: '' } }),
    list: vi.fn(async () => options.list ?? { ok: true as const, value: { repo: REPO, tasks, problems: [] } }),
    task: vi.fn(async (_repo: string, id: string): Promise<Result<TaskResponse>> => {
      const found = details.get(id)
      return found === undefined ? { ok: false, message: '没有这个任务', code: 'not-found' } : { ok: true, value: { task: found, path: `/repo/pm/tasks/${id}.md` } }
    }),
    change: vi.fn(async (_repo, id, by, _revision, change): Promise<Result<TaskResponse>> => {
      const current = details.get(id)
      if (current === undefined) return { ok: false, message: '没有这个任务' }
      let next = { ...current, revision: 'fedcba9876543210' }
      if (change.kind === 'status') next = { ...next, status: change.status }
      if (change.kind === 'claim') next = { ...next, owner: change.owner ?? by }
      if (change.kind === 'acceptance') {
        next = { ...next, acceptanceItems: next.acceptanceItems.map(item => (item.index === change.index ? { ...item, checked: change.checked } : item)) }
      }
      if (change.kind === 'log') next = { ...next, log: [...next.log, { date: '2026-12-03', actor: by, note: change.note }] }
      details.set(id, next)
      return { ok: true, value: { task: next, path: `/repo/pm/tasks/${id}.md` } }
    }),
    create: vi.fn(async (_repo, by, input): Promise<Result<TaskResponse>> => {
      const created = detail(summary('JX-PKG-004', 'todo', { title: input.title }), { log: [{ date: '2026-12-03', actor: by, note: '创建任务' }] })
      details.set(created.id, created)
      return { ok: true, value: { task: created, path: '/repo/pm/tasks/JX-PKG-004.md' } }
    }),
  }
  return api
}

function memoryStore(initial: Record<string, string> = {}): Memory & { data: Record<string, string> } {
  const data = { ...initial }
  return { data, get: key => data[key], set: (key, value) => { data[key] = value } }
}

function renderPage(overrides: Partial<DevTasksInjected> = {}, dict: Record<string, string> = zh) {
  const injected: DevTasksInjected = {
    api: fakeApi(),
    doneLimit: 10,
    handToAgent: vi.fn(() => 'workspace' as const),
    openFile: vi.fn(async () => 'opened' as const),
    copyText: vi.fn(async () => true),
    memory: memoryStore(),
    ...overrides,
  }
  render(<DevTasksPage t={translator(dict)} {...injected} />)
  return injected
}

describe('「开发任务」页', () => {
  it('五列看板：列名、数量、卡片；页面根元素带 jx-surface', async () => {
    renderPage()
    const board = await screen.findByRole('region', { name: '待办' }, { timeout: 4000 })
    expect(board).toBeTruthy()
    for (const name of ['进行中', '评审中', '阻塞', '已完成']) expect(screen.getByRole('region', { name })).toBeTruthy()
    expect(within(board).getByRole('button', { name: /JX-PKG-001\s*P0\s*标题 JX-PKG-001\s*没人认领/ })).toBeTruthy()
    expect(document.querySelector('[data-jx-dev-tasks]')?.classList.contains('jx-surface')).toBe(true)
    expect(screen.getByRole('status').textContent).toContain('共 5 个任务')
  })

  it('原型同名字段在卡片和抽屉中显示原文', async () => {
    const task = summary('JX-PKG-001', 'todo', { area: 'constructor', stage: 'toString', priority: 'valueOf' })
    renderPage({ api: fakeApi({ tasks: [task] }) })
    const card = await screen.findByRole('button', { name: /JX-PKG-001\s*valueOf\s*标题/ })
    expect(card.textContent).toContain('valueOf')
    await userEvent.setup().click(card)
    const drawer = await screen.findByRole('dialog', { name: task.id })
    for (const literal of ['constructor', 'toString', 'valueOf']) expect(drawer.textContent).toContain(literal)
    expect(drawer.textContent).not.toContain('[native code]')
  })

  it('搜索框筛卡片，清除筛选回到全部', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('region', { name: '待办' }, { timeout: 4000 })
    await user.type(screen.getByRole('textbox', { name: '搜索任务' }), 'ADM')
    expect(screen.queryByRole('button', { name: /JX-PKG-001/ })).toBeNull()
    expect(screen.getByRole('button', { name: /JX-ADM-001/ })).toBeTruthy()
    expect(screen.getByText(/筛出 1 个/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '清除筛选' }))
    expect(screen.getByRole('button', { name: /JX-PKG-001/ })).toBeTruthy()
  })

  it('读取中、出错可以重试、没有工作区、没有任务目录、没有任务', async () => {
    const user = userEvent.setup()
    let fail = true
    const api = fakeApi()
    api.list = vi.fn(async () => (fail ? { ok: false as const, message: '读写任务文件失败' } : { ok: true as const, value: { repo: REPO, tasks: [], problems: [] } }))
    renderPage({ api })
    expect(screen.getByText('正在读取工作区…')).toBeTruthy()
    expect(await screen.findByText('读写任务文件失败')).toBeTruthy()
    fail = false
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('还没有任务')).toBeTruthy()
    cleanup()
    renderPage({ api: fakeApi({ repos: { ok: true, value: { repos: [], defaultActor: '' } } }) })
    expect(await screen.findByText('还没有能管任务的工作区')).toBeTruthy()
    cleanup()
    renderPage({ api: fakeApi({ repos: { ok: true, value: { repos: [{ key: 'ws-2', title: 'notes', hasTasks: false }], defaultActor: '' } } }) })
    expect(await screen.findByText('这个工作区里没有任务目录')).toBeTruthy()
    expect((screen.getByRole('button', { name: '新建任务' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('读不了的文件：提示条可以展开看是哪些', async () => {
    const user = userEvent.setup()
    renderPage({ api: fakeApi({ list: { ok: true, value: { repo: REPO, tasks: [summary('JX-PKG-001', 'todo')], problems: [{ file: 'JX-PKG-009.md', message: '是符号链接，不读' }] } } }) })
    expect(await screen.findByText('有 1 个文件读不了，没有显示在看板上')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '看是哪些' }))
    expect(screen.getByText('JX-PKG-009.md')).toBeTruthy()
  })

  it('详情抽屉：字段、背景、验收、日志；勾验收、认领带着版本和署名去改', async () => {
    const user = userEvent.setup()
    const injected = renderPage({ memory: memoryStore({ 'jx.dev-tasks.actor': 'alice' }) })
    await user.click(await screen.findByRole('button', { name: /JX-PKG-001/ }))
    const dialog = await screen.findByRole('dialog', { name: 'JX-PKG-001' })
    expect(dialog.closest('.jx-surface') ?? dialog.querySelector('.jx-surface')).toBeTruthy()
    expect(await within(dialog).findByText('把这件事做完。')).toBeTruthy()
    expect(within(dialog).getByText('pm/tasks/JX-PKG-001.md')).toBeTruthy()
    expect(within(dialog).getByText('claude：创建任务')).toBeTruthy()
    await user.click(within(dialog).getByRole('checkbox', { name: '第一条' }))
    await waitFor(() => { expect(injected.api.change).toHaveBeenCalledWith('ws-1', 'JX-PKG-001', 'alice', '0123456789abcdef', { kind: 'acceptance', index: 0, checked: true }) })
    await waitFor(() => { expect((within(dialog).getByRole('checkbox', { name: '第一条' }) as HTMLInputElement).checked).toBe(true) })
    await user.click(within(dialog).getByRole('button', { name: '认领' }))
    await waitFor(() => { expect(injected.api.change).toHaveBeenLastCalledWith('ws-1', 'JX-PKG-001', 'alice', 'fedcba9876543210', { kind: 'claim' }) })
    expect(await within(dialog).findByRole('button', { name: '放弃认领' })).toBeTruthy()
  })

  it('交给 Agent：提示词带编号、文件路径、背景和验收；打开任务文件；复制路径', async () => {
    const user = userEvent.setup()
    const injected = renderPage()
    await user.click(await screen.findByRole('button', { name: /JX-PKG-002/ }))
    const dialog = await screen.findByRole('dialog', { name: 'JX-PKG-002' })
    await within(dialog).findByText('把这件事做完。')
    await user.click(within(dialog).getByRole('button', { name: '交给 Agent' }))
    expect(injected.handToAgent).toHaveBeenCalledTimes(1)
    const [repo, prompt] = vi.mocked(injected.handToAgent).mock.calls[0] as [RepoInfo, string]
    expect(repo.key).toBe('ws-1')
    expect(prompt).toContain('JX-PKG-002')
    expect(prompt).toContain('pm/tasks/JX-PKG-002.md')
    expect(prompt).toContain('把这件事做完。')
    expect(prompt).toContain('- [ ] 第一条')
    expect(prompt).toContain('开发任务')
    expect(await within(dialog).findByText(/已开好新会话/)).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: '打开任务文件' }))
    expect(injected.openFile).toHaveBeenCalledWith('/repo/pm/tasks/JX-PKG-002.md')
    await user.click(within(dialog).getByRole('button', { name: '复制任务文件路径' }))
    expect(injected.copyText).toHaveBeenCalledWith('/repo/pm/tasks/JX-PKG-002.md')
  })

  it('没有署名时先请人填，填完接着做，并记在浏览器里', async () => {
    const user = userEvent.setup()
    const memory = memoryStore()
    const injected = renderPage({ memory })
    await user.click(await screen.findByRole('button', { name: /JX-PKG-001/ }))
    const dialog = await screen.findByRole('dialog', { name: 'JX-PKG-001' })
    await within(dialog).findByText('把这件事做完。')
    await user.click(within(dialog).getByRole('button', { name: '认领' }))
    const ask = await screen.findByRole('dialog', { name: '先填一个署名' })
    const field = within(ask).getByRole('textbox', { name: '署名' })
    await user.type(field, 'a b')
    expect((within(ask).getByRole('button', { name: '确定' }) as HTMLButtonElement).disabled).toBe(true)
    await user.clear(field)
    await user.type(field, 'alice')
    await user.click(within(ask).getByRole('button', { name: '确定' }))
    await waitFor(() => { expect(injected.api.change).toHaveBeenCalledWith('ws-1', 'JX-PKG-001', 'alice', '0123456789abcdef', { kind: 'claim' }) })
    expect(memory.data['jx.dev-tasks.actor']).toBe('alice')
  })

  it('匠心新建任务必须选择工作线，显式选择 0 后可以提交并打开详情', async () => {
    const user = userEvent.setup()
    const injected = renderPage({ memory: memoryStore({ 'jx.dev-tasks.actor': 'alice' }) })
    await screen.findByRole('region', { name: '待办' }, { timeout: 4000 })
    await user.click(screen.getByRole('button', { name: '新建任务' }))
    const dialog = await screen.findByRole('dialog', { name: '新建任务' })
    await user.type(within(dialog).getByRole('textbox', { name: '标题' }), '一个新任务')
    await user.type(within(dialog).getByRole('textbox', { name: '验收' }), '甲{enter}乙')
    const wave = within(dialog).getByRole('combobox', { name: '工作线' })
    expect(wave.textContent).toContain('请选择工作线')
    await user.click(within(dialog).getByRole('button', { name: '新建' }))
    expect(injected.api.create).not.toHaveBeenCalled()
    expect(wave.getAttribute('aria-invalid')).toBe('true')
    await user.click(wave)
    await user.click(await screen.findByRole('option', { name: '0 收拢' }))
    await user.click(within(dialog).getByRole('button', { name: '新建' }))
    await waitFor(() => { expect(injected.api.create).toHaveBeenCalledTimes(1) })
    const [, by, input] = vi.mocked(injected.api.create).mock.calls[0] as [string, string, Record<string, unknown>]
    expect(by).toBe('alice')
    expect(input).toMatchObject({ title: '一个新任务', stage: 'MX', area: 'PKG', wave: 0, priority: 'P1', type: 'feature', estimate: '1d', acceptance: ['甲', '乙'] })
    expect(await screen.findByRole('dialog', { name: 'JX-PKG-004' })).toBeTruthy()
  })

  it('英文界面', async () => {
    renderPage({}, en)
    expect(await screen.findByRole('region', { name: 'To do' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New task' })).toBeTruthy()
  })
})
