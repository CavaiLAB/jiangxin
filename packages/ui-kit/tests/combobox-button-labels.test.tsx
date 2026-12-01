import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from '../src/index.ts'

afterEach(cleanup)

const items = ['仪表', '机床']

function CategoryChoice({ defaultValue = null, disabled = false }: { defaultValue?: string | null; disabled?: boolean }) {
  return (
    <Combobox items={items} defaultValue={defaultValue} disabled={disabled}>
      <ComboboxInput aria-label="类别" triggerLabel="展开类别列表" showClear clearLabel="清除类别选择" disabled={disabled} />
      <ComboboxContent>
        <ComboboxList>
          {(item: string) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

it('按名字找到展开按钮，点击能开合列表；选择后按名字找到清除按钮并清空', async () => {
  const user = userEvent.setup()
  render(<CategoryChoice />)

  const input = screen.getByRole('combobox', { name: '类别' }) as HTMLInputElement
  const trigger = screen.getByRole('button', { name: '展开类别列表' })
  await user.click(trigger)
  await screen.findByRole('listbox')
  await user.click(trigger)
  await waitFor(() => { expect(screen.queryByRole('listbox')).toBeNull() })

  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: '仪表' }))
  expect(input.value).toBe('仪表')
  await waitFor(() => { expect(screen.queryByRole('listbox', { hidden: true })).toBeNull() })
  await user.click(screen.getByRole('button', { name: '清除类别选择' }))
  expect(input.value).toBe('')
  expect(screen.getByRole('button', { name: '展开类别列表' })).toBeTruthy()
})

it.each([
  { value: null, name: '展开类别列表' },
  { value: '仪表', name: '清除类别选择' },
])('禁用时按钮仍有名字「$name」', ({ value, name }) => {
  render(<CategoryChoice defaultValue={value} disabled />)
  const button = screen.getByRole('button', { name }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
})
