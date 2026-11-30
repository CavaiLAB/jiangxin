import * as React from 'react'
import clsx from 'clsx'
import { Loader2 } from 'lucide-react'
import css from './Spinner.module.css'

export interface SpinnerProps extends Omit<React.ComponentPropsWithoutRef<'svg'>, 'children'> {
  /** 独立呈现加载状态时传入读屏名称；纯装饰（旁边已有文字）时省略。 */
  readonly label?: string
}

/** 轻量加载指示器（DSH 规范），尊重 prefers-reduced-motion。 */
export const Spinner = React.forwardRef(function Spinner(
  { label, className, ...props }: SpinnerProps,
  ref: React.ForwardedRef<SVGSVGElement>,
) {
  return (
    <Loader2
      ref={ref}
      data-slot="spinner"
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={clsx(css.spinner, className)}
      {...props}
    />
  )
})
