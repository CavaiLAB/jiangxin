// 按 shadcn base-nova 的 Combobox 组合输入框与列表。自由输入用 Base UI 的 Autocomplete，提交用户实际输入的值。
import * as React from 'react'
import { Autocomplete as Primitive } from '@base-ui/react/autocomplete'
import { Input } from './input.tsx'

interface ComboboxInputProps {
  id: string
  name: string
  items: readonly string[]
  defaultValue?: string
  placeholder?: string
  required?: boolean
  disabled?: boolean
  maxLength?: number
  emptyText: string
}

export const ComboboxInput = React.forwardRef(function ComboboxInput(
  { id, name, items, defaultValue, placeholder, required, disabled, maxLength, emptyText }: ComboboxInputProps,
  ref: React.ForwardedRef<HTMLInputElement>
) {
  return (
    <Primitive.Root items={items} name={name} defaultValue={defaultValue} required={required} disabled={disabled} openOnInputClick>
      <Primitive.Input ref={ref} id={id} maxLength={maxLength} placeholder={placeholder} render={<Input />} />
      <Primitive.Portal>
        <Primitive.Positioner className="z-60" sideOffset={4}>
          <Primitive.Popup className="max-h-(--available-height) w-(--anchor-width) overflow-y-auto rounded-md border border-border bg-surface p-1 text-sm text-foreground shadow-lg">
            <Primitive.Empty className="px-2 py-1.5 text-muted-foreground empty:hidden">{emptyText}</Primitive.Empty>
            <Primitive.List>{(item: string) => (
              <Primitive.Item key={item} value={item} className="cursor-default rounded-sm px-2 py-1.5 break-all data-highlighted:bg-accent">
                {item}
              </Primitive.Item>
            )}</Primitive.List>
          </Primitive.Popup>
        </Primitive.Positioner>
      </Primitive.Portal>
    </Primitive.Root>
  )
})
