import { createRef, type ComponentProps } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import {
  Combobox, ComboboxChips, ComboboxChipsInput, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList,
} from '../src/index.ts'

afterEach(cleanup)

const items = ['仪表', '机床']

function Options({ anchor }: Pick<ComponentProps<typeof ComboboxContent>, 'anchor'>) {
  return (
    <ComboboxContent anchor={anchor}>
      <ComboboxList>
        {(item: string) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
      </ComboboxList>
    </ComboboxContent>
  )
}

function Single({ label, anchor }: { label: string } & Pick<ComponentProps<typeof ComboboxContent>, 'anchor'>) {
  return (
    <Combobox items={items}>
      <ComboboxInput aria-label={label} triggerLabel={`展开${label}`} />
      <Options anchor={anchor} />
    </Combobox>
  )
}

// jsdom 没有布局。只给待辨别的元素指定宽度，用定位器实际写出的 --anchor-width 识别它采用的元素。
function markWidth(element: Element, width: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width, height: 34 }))
}

async function expectPopup(width: number, chips: boolean) {
  const list = await screen.findByRole('listbox')
  const popup = list.closest<HTMLElement>('[data-slot="combobox-content"]')!
  await waitFor(() => {
    expect(popup.parentElement!.style.getPropertyValue('--anchor-width')).toBe(`${width}px`)
  })
  expect(popup.dataset.chips).toBe(String(chips))
}

it('两个单选默认各自按本实例的输入外框定位', async () => {
  const user = userEvent.setup()
  render(<><Single label="类别" /><Single label="车间" /></>)
  const category = screen.getByRole('combobox', { name: '类别' })
  const workshop = screen.getByRole('combobox', { name: '车间' })
  markWidth(category.closest('[data-slot="input-group"]')!, 210)
  markWidth(workshop.closest('[data-slot="input-group"]')!, 320)

  await user.click(category)
  await expectPopup(210, false)
  await user.keyboard('{Escape}')
  await waitFor(() => { expect(screen.queryByRole('listbox', { hidden: true })).toBeNull() })

  await user.click(workshop)
  await expectPopup(320, false)
})

it('单选显式锚点优先于输入外框，仍使用单选弹层', async () => {
  const user = userEvent.setup()
  const anchor = createRef<HTMLDivElement>()
  render(<><div ref={anchor} /><Single label="类别" anchor={anchor} /></>)
  const input = screen.getByRole('combobox')
  markWidth(input.closest('[data-slot="input-group"]')!, 210)
  markWidth(anchor.current!, 370)

  await user.click(input)
  await expectPopup(370, false)
})

it.each([
  { mode: '提供外框锚点', explicit: true, width: 280 },
  { mode: '未给锚点时回退到输入框', explicit: false, width: 160 },
])('没有单选外框的多选保留原有定位：$mode', async ({ explicit, width }) => {
  const user = userEvent.setup()
  const anchor = createRef<HTMLDivElement>()
  render(
    <Combobox multiple items={items}>
      <ComboboxChips ref={anchor}><ComboboxChipsInput aria-label="类别" /></ComboboxChips>
      <Options anchor={explicit ? anchor : undefined} />
    </Combobox>,
  )
  const input = screen.getByRole('combobox')
  markWidth(anchor.current!, 280)
  markWidth(input, 160)
  await user.click(input)
  await expectPopup(width, explicit)
})
