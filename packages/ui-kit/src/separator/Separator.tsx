import * as React from 'react'
import clsx from 'clsx'
import css from './Separator.module.css'

export interface SeparatorProps extends React.ComponentPropsWithoutRef<'div'> {
  readonly orientation?: 'horizontal' | 'vertical'
  readonly decorative?: boolean
}

/** 0.5px 分隔线，颜色取 DSH 的 --dsw-alias-border-l2。 */
export const Separator = React.forwardRef(function Separator(
  { orientation = 'horizontal', decorative = true, className, ...props }: SeparatorProps,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return (
    <div
      ref={ref}
      data-slot="separator"
      data-orientation={orientation}
      role={decorative ? 'none' : 'separator'}
      aria-orientation={decorative ? undefined : orientation}
      className={clsx(orientation === 'vertical' ? css.vertical : css.horizontal, className)}
      {...props}
    />
  )
})
