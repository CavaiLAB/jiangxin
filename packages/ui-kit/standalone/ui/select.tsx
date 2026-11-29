// shadcn base-nova 单选下拉框。选项标签、表单值与键盘导航交给 Base UI。
import * as React from 'react'
import { Select as Primitive } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from 'cn'

export const Select = Primitive.Root
export const SelectValue = Primitive.Value

export const SelectTrigger = React.forwardRef(function SelectTrigger(
  { children, className, ...props }: Primitive.Trigger.Props, ref: React.ForwardedRef<HTMLButtonElement>
) {
  return (
    <Primitive.Trigger ref={ref} data-slot="select-trigger" className={cn('flex h-10 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-surface px-3 text-left text-base text-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60', className)} {...props}>
      {children}
      <Primitive.Icon><ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" /></Primitive.Icon>
    </Primitive.Trigger>
  )
})

export const SelectContent = React.forwardRef(function SelectContent(
  { className, children, ...props }: Primitive.Popup.Props, ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <Primitive.Portal>
      <Primitive.Positioner align="start" alignItemWithTrigger={false} sideOffset={4} className="z-60">
        <Primitive.Popup ref={ref} data-slot="select-content"
          className={cn('max-h-(--available-height) w-(--anchor-width) overflow-y-auto rounded-md border border-border bg-surface p-1 text-sm text-foreground shadow-lg', className)} {...props}>
          <Primitive.List>{children}</Primitive.List>
        </Primitive.Popup>
      </Primitive.Positioner>
    </Primitive.Portal>
  )
})

export const SelectItem = React.forwardRef(function SelectItem(
  { className, children, ...props }: Primitive.Item.Props, ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <Primitive.Item ref={ref} data-slot="select-item" className={cn('flex min-h-9 cursor-default items-center justify-between gap-2 rounded-sm px-2 py-1.5 data-highlighted:bg-accent data-highlighted:outline-none data-disabled:opacity-50', className)} {...props}>
      <Primitive.ItemText className="min-w-0 break-words">{children}</Primitive.ItemText>
      <Primitive.ItemIndicator><Check className="size-4 text-link" aria-hidden="true" /></Primitive.ItemIndicator>
    </Primitive.Item>
  )
})
