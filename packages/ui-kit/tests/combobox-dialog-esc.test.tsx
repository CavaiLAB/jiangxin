import type { ComponentProps } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import {
  Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList, PortalContainerProvider,
} from '../src/index.ts'

afterEach(cleanup)

type InputKeyDown = NonNullable<ComponentProps<typeof ComboboxInput>['onKeyDown']>

async function renderSelection(location: 'dialog' | 'page', onKeyDown?: InputKeyDown) {
  const inDialog = location === 'dialog'
  const user = userEvent.setup()
  const onChange = vi.fn()
  const onEscape = vi.fn()
  const items = ['机床', '仪表']
  const selection = (
    <Combobox items={items} defaultValue="仪表" onValueChange={onChange}>
      <ComboboxInput aria-label="类别" triggerLabel="展开类别列表" onKeyDown={onKeyDown} />
      <ComboboxContent>
        <ComboboxList>
          {(item: string) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
  render(
    <div role={inDialog ? 'dialog' : undefined} onKeyDown={event => { if (event.key === 'Escape') onEscape() }}>
      {inDialog ? <PortalContainerProvider>{selection}</PortalContainerProvider> : selection}
    </div>,
  )

  await user.tab()
  const input = screen.getByRole('combobox', { name: '类别' }) as HTMLInputElement
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('仪表')
  expect(screen.queryByRole('listbox', { hidden: true })).toBeNull()
  return { user, input, onChange, onEscape }
}

it('弹窗内列表收起时按 Esc，保留单选值，外壳收到同一次按键', async () => {
  const { user, input, onChange, onEscape } = await renderSelection('dialog')
  await user.keyboard('{Escape}')
  expect(onChange).not.toHaveBeenCalled()
  expect(input.value).toBe('仪表')
  expect(onEscape).toHaveBeenCalledTimes(1)
})

it('页面上的单选保留 Base UI 的行为：Esc 先清空值，再按才向外冒泡', async () => {
  const { user, input, onChange, onEscape } = await renderSelection('page')
  await user.keyboard('{Escape}')
  expect(onChange.mock.calls.map(([value]) => value)).toEqual([null])
  expect(input.value).toBe('')
  expect(onEscape).not.toHaveBeenCalled()

  await user.keyboard('{Escape}')
  expect(onEscape).toHaveBeenCalledTimes(1)
})

it('组字中的 Esc 留给输入法；调用方接管按键时，仍由调用方决定是否冒泡', async () => {
  const onKeyDown = vi.fn<InputKeyDown>()
  const { input, onChange, onEscape } = await renderSelection('dialog', onKeyDown)

  fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
  expect(onEscape).not.toHaveBeenCalled()
  expect(onChange).not.toHaveBeenCalled()
  expect(input.value).toBe('仪表')

  onKeyDown.mockImplementationOnce(event => { event.preventBaseUIHandler() })
  fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
  expect(onKeyDown).toHaveBeenCalledTimes(2)
  expect(onEscape).toHaveBeenCalledTimes(1)
  expect(onChange).not.toHaveBeenCalled()
  expect(input.value).toBe('仪表')
})

it.each(['page', 'dialog'] as const)('键盘全选再删除只清空一次单选值（%s）', async location => {
  const { user, input, onChange } = await renderSelection(location)
  await user.keyboard('{Control>}a{/Control}{Backspace}')
  expect(input.value).toBe('')
  expect(onChange.mock.calls.map(([value, event]) => [value, event.reason])).toEqual([[null, 'input-clear']])
  expect(document.activeElement).toBe(input)
  expect(input.getAttribute('aria-expanded')).toBe('false')
})

it.each(['page', 'dialog'] as const)('逐字退格只在删完最后一个字时清空单选值（%s）', async location => {
  const { user, input, onChange } = await renderSelection(location)
  await user.keyboard('{End}{Backspace}')
  expect(input.value).toBe('仪')
  expect(onChange).not.toHaveBeenCalled()

  await user.keyboard('{Backspace}')
  expect(input.value).toBe('')
  expect(onChange.mock.calls.map(([value, event]) => [value, event.reason])).toEqual([[null, 'input-clear']])
  expect(document.activeElement).toBe(input)
  expect(input.getAttribute('aria-expanded')).toBe('true')
})
