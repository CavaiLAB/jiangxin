// shadcn base-nova 徽标。语义色成对使用，文字交给调用方。
import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'

const badgeVariants = cva('inline-flex w-fit shrink-0 items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium whitespace-nowrap', {
  variants: {
    variant: {
      neutral: 'bg-muted text-muted-foreground',
      success: 'bg-success-surface text-success',
      warning: 'bg-warning-surface text-warning',
      danger: 'bg-danger-surface text-danger',
    },
  },
  defaultVariants: { variant: 'neutral' },
})

export const Badge = React.forwardRef(function Badge(
  { className, variant, ...props }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>,
  ref: React.ForwardedRef<HTMLSpanElement>
) {
  return <span ref={ref} data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
})
