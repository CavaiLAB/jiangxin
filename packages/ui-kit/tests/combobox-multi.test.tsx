import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import {
  Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxContent, ComboboxEmpty,
  ComboboxItem, ComboboxList, ComboboxValue, PortalContainerProvider, useComboboxAnchor,
} from '../src/index.ts'

const items = ['机床', '机器人', '仪表']

function CategoryFilter({ disabled, initial = [], onChange }: {
  disabled?: boolean
  initial?: string[]
  onChange: (values: string[]) => void
}) {
  const anchor = useComboboxAnchor()
  return (
    <Combobox multiple items={items} defaultValue={initial} onValueChange={onChange} disabled={disabled}>
      <ComboboxChips ref={anchor} aria-label="已选类别">
        <ComboboxValue>{(values: string[]) => values.map(value => (
          <ComboboxChip key={value} removeLabel={`移除${value}`}>{value}</ComboboxChip>
        ))}</ComboboxValue>
        <ComboboxChipsInput aria-label="类别" />
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>没有匹配的类别</ComboboxEmpty>
        <ComboboxList>
          {(value: string) => <ComboboxItem key={value} value={value}>{value}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

afterEach(cleanup)

it('连续选择两项，按名字删除其中一项，剩下的值和焦点正确', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<CategoryFilter onChange={values => onChange(values)} />)

  const input = screen.getByRole('combobox', { name: '类别' })
  await user.click(input)
  await user.click(await screen.findByRole('option', { name: '机床' }))
  await user.click(screen.getByRole('option', { name: '仪表' }))
  expect(onChange.mock.calls).toEqual([[['机床']], [['机床', '仪表']]])
  expect(screen.getByRole('option', { name: '仪表' }).getAttribute('aria-selected')).toBe('true')
  const retainedChip = screen.getByRole('group', { name: '仪表' })
  expect(within(retainedChip).getByRole('button', { name: '移除仪表' })).toBeTruthy()

  const removedChip = screen.getByRole('group', { name: '机床' })
  await user.click(within(removedChip).getByRole('button', { name: '移除机床' }))
  expect(onChange).toHaveBeenLastCalledWith(['仪表'])
  expect(screen.queryByRole('button', { name: '移除机床' })).toBeNull()
  expect(screen.getByRole('button', { name: '移除仪表' })).toBeTruthy()
  expect(document.activeElement).toBe(input)
})

it('禁用整个多选后，点击删除按钮或输入框都不能修改选择', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<CategoryFilter initial={['仪表']} disabled onChange={onChange} />)

  const input = screen.getByRole('combobox', { name: '类别' }) as HTMLInputElement
  expect(input.disabled).toBe(true)
  await user.click(screen.getByRole('button', { name: '移除仪表' }))
  await user.click(input)
  expect(onChange).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: '移除仪表' })).toBeTruthy()
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('在弹窗里，第一次 Esc 关列表，退场后第二次 Esc 交给外壳并保留已选项', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  const onEscape = vi.fn()
  render(
    <div role="dialog" aria-label="筛选" onKeyDown={event => { if (event.key === 'Escape') onEscape() }}>
      <PortalContainerProvider>
        <CategoryFilter initial={['仪表']} onChange={onChange} />
      </PortalContainerProvider>
    </div>,
  )
  const input = screen.getByRole('combobox')
  await user.click(input)
  await screen.findByRole('listbox')
  await user.keyboard('{Escape}')
  await waitFor(() => { expect(screen.queryByRole('listbox', { hidden: true })).toBeNull() })
  expect(onEscape).not.toHaveBeenCalled()

  fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
  expect(onEscape).not.toHaveBeenCalled()
  await user.keyboard('{Escape}')
  expect(onEscape).toHaveBeenCalledTimes(1)
  expect(onChange).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: '移除仪表' })).toBeTruthy()
})
