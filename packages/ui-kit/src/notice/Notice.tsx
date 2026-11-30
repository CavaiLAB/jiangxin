import * as React from 'react'
import clsx from 'clsx'
import css from './Notice.module.css'

export type NoticeTone = 'neutral' | 'danger' | 'warning' | 'success'

export interface NoticeProps extends React.ComponentPropsWithoutRef<'div'> {
  readonly tone?: NoticeTone
}

/**
 * 提示条（DSH 规范）：使用 --dsw-alias-state-* 成组语义色，配合图标与文字传达状态。
 * role 缺省为 "alert"；非报错提示请显式传 role="status" 或 role={undefined}。
 */
export const Notice = React.forwardRef(function Notice(
  { tone = 'neutral', role = 'alert', className, ...props }: NoticeProps,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return (
    <div
      ref={ref}
      data-slot="notice"
      data-tone={tone}
      role={role}
      className={clsx(css.notice, css[tone], className)}
      {...props}
    />
  )
})

export const NoticeTitle = React.forwardRef(function NoticeTitle(
  { className, ...props }: React.ComponentPropsWithoutRef<'div'>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return <div ref={ref} data-slot="notice-title" className={clsx(css.title, className)} {...props} />
})

export const NoticeDescription = React.forwardRef(function NoticeDescription(
  { className, ...props }: React.ComponentPropsWithoutRef<'div'>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return <div ref={ref} data-slot="notice-description" className={clsx(css.description, className)} {...props} />
})
