// shadcn base-nova 弹窗。保留 Base UI 的焦点与模态行为，使用独立页面的主题和按钮。
import * as React from 'react'
import { Dialog as Primitive } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { cn } from 'cn'
import { Button } from './button.tsx'

export const Dialog = Primitive.Root
export const DialogTitle = Primitive.Title
export const DialogDescription = Primitive.Description

export const DialogContent = React.forwardRef(function DialogContent(
  { className, closeLabel, closeDisabled, placement = 'center', children, ...props }: Primitive.Popup.Props & {
    closeLabel: string
    closeDisabled?: boolean
    placement?: 'center' | 'right'
  }, ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <Primitive.Portal>
      <Primitive.Backdrop className="fixed inset-0 z-40 bg-panel/55" />
      <Primitive.Popup ref={ref} data-slot="dialog-content"
        className={cn('fixed z-50 overflow-y-auto overscroll-contain border border-border bg-surface text-foreground shadow-xl',
          placement === 'right' ? 'inset-y-0 right-0 h-dvh max-h-dvh w-[min(32rem,96vw)]' :
            'top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg',
          className)} {...props}>
        {children}
        <Primitive.Close disabled={closeDisabled} aria-label={closeLabel}
          render={<Button size="icon-sm" variant="ghost" className="absolute top-4 right-4" />}>
          <X aria-hidden="true" />
        </Primitive.Close>
      </Primitive.Popup>
    </Primitive.Portal>
  )
})

export const DialogHeader = React.forwardRef(function DialogHeader(
  { className, ...props }: React.ComponentProps<'div'>, ref: React.ForwardedRef<HTMLDivElement>
) {
  return <div ref={ref} data-slot="dialog-header" className={cn('space-y-1.5 border-b border-border py-5 pr-16 pl-6', className)} {...props} />
})

export const DialogFooter = React.forwardRef(function DialogFooter(
  { className, ...props }: React.ComponentProps<'div'>, ref: React.ForwardedRef<HTMLDivElement>
) {
  return <div ref={ref} data-slot="dialog-footer" className={cn('flex justify-end gap-2 border-t border-border bg-sunken/60 px-6 py-4', className)} {...props} />
})
