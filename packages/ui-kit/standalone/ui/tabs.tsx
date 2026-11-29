// shadcn base-nova 线形页签。方向键和面板关联由 Base UI 处理。
import * as React from 'react'
import { Tabs as Primitive } from '@base-ui/react/tabs'
import { cn } from 'cn'

export const Tabs = Primitive.Root
export const TabsContent = Primitive.Panel

export const TabsList = React.forwardRef(function TabsList(
  { className, ...props }: Primitive.List.Props, ref: React.ForwardedRef<HTMLDivElement>
) {
  return <Primitive.List ref={ref} data-slot="tabs-list" className={cn('flex items-center gap-5', className)} {...props} />
})

export const TabsTrigger = React.forwardRef(function TabsTrigger(
  { className, ...props }: Primitive.Tab.Props, ref: React.ForwardedRef<HTMLButtonElement>
) {
  return <Primitive.Tab ref={ref} data-slot="tabs-trigger"
    className={cn('inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 border-b-2 border-transparent px-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-active:border-primary data-active:text-link focus-visible:outline-offset-[-3px] disabled:opacity-50', className)} {...props} />
})
