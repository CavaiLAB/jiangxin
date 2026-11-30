// shadcn base-nova 操作菜单。保留菜单语义、焦点归还及禁用项，危险项使用匠心错误色。
import * as React from 'react'
import { Menu as Primitive } from '@base-ui/react/menu'
import { cn } from 'cn'

export const DropdownMenu = Primitive.Root
export const DropdownMenuTrigger = Primitive.Trigger

export const DropdownMenuContent = React.forwardRef(function DropdownMenuContent(
  { className, side = 'bottom', align = 'end', ...props }: Primitive.Popup.Props & Pick<Primitive.Positioner.Props, 'side' | 'align'>,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <Primitive.Portal>
      <Primitive.Positioner side={side} align={align} sideOffset={4} className="z-60">
        <Primitive.Popup ref={ref} data-slot="dropdown-menu-content" className={cn('min-w-36 rounded-md border border-border bg-surface p-1 text-sm text-foreground shadow-lg', className)} {...props} />
      </Primitive.Positioner>
    </Primitive.Portal>
  )
})

export const DropdownMenuItem = React.forwardRef(function DropdownMenuItem(
  { className, variant, ...props }: Primitive.Item.Props & { variant?: 'destructive' }, ref: React.ForwardedRef<HTMLDivElement>
) {
  return <Primitive.Item ref={ref} data-slot="dropdown-menu-item"
    className={cn('flex min-h-9 cursor-default items-center gap-2 rounded-sm px-2.5 py-1.5 data-highlighted:bg-accent data-highlighted:outline-none data-disabled:opacity-50 [&_svg]:size-4',
      variant === 'destructive' && 'text-danger data-highlighted:bg-danger-surface', className)} {...props} />
})
