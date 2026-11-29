// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { createApi, type Catalog, type Model } from '../src/api'
import { ModelServicesPage } from '../src/model-page'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('操作菜单对选中的模型执行下线和确认移除，目录刷新后详情切回剩余模型', async () => {
  // 测试使用桌面列布局，窄屏的跳转在真实浏览器中检查。
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const user = userEvent.setup()
  const first: Model = {
    name: 'catalog-a', label: '模型甲', remoteName: 'upstream-a', kind: 'chat', capacity: 4096,
    upstreamId: 'source', allTenants: true, tenants: [], enabled: true, revision: 1,
  }
  const second = { ...first, name: 'catalog-b', label: '模型乙', remoteName: 'upstream-b', revision: 7 }
  let catalog: Catalog = { upstreams: [], models: [first, second] }
  const api = {
    ...createApi(),
    catalog: async () => catalog,
    publish: vi.fn(async (item: Model) => {
      catalog = { ...catalog, models: [first, { ...item, enabled: false, revision: item.revision + 1 }] }
    }),
    remove: vi.fn(async () => { catalog = { ...catalog, models: [first] } }),
  }
  function Page() {
    const [value, setValue] = useState(catalog)
    return <ModelServicesPage api={api} catalog={value} onCatalog={setValue} onAccessError={vi.fn()} />
  }
  render(<Page />)
  await user.click(screen.getByRole('button', { name: '查看模型乙详情' }))
  expect(within(screen.getByRole('complementary', { name: '模型详情' })).getByText('upstream-b')).toBeTruthy()
  const more = screen.getByRole('button', { name: '模型乙的更多操作' })
  await user.click(more)
  expect(screen.getByRole('menuitem', { name: '移除模型' }).getAttribute('aria-disabled')).toBe('true')
  await user.click(screen.getByRole('menuitem', { name: '下线模型' }))
  expect(api.publish).toHaveBeenCalledWith(second)
  await screen.findByText('模型已下线。')
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  const trigger = screen.getByRole('button', { name: '模型乙的更多操作' })
  trigger.focus()
  await user.keyboard('{Enter}')
  await user.click(await screen.findByRole('menuitem', { name: '移除模型' }))
  const dialog = await screen.findByRole('dialog', { name: '移除模型' })
  expect(api.remove).not.toHaveBeenCalled()
  await user.click(within(dialog).getByRole('button', { name: '确认移除' }))
  expect(api.remove).toHaveBeenCalledWith('models', 'catalog-b', 8)
  expect(within(screen.getByRole('complementary', { name: '模型详情' })).getByText('upstream-a')).toBeTruthy()
})
