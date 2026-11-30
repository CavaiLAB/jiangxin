import * as React from 'react'
import clsx from 'clsx'
import { Separator } from '../separator/Separator.tsx'
import css from './Field.module.css'

/**
 * 表单字段排版件（DSH 规范）：使用 CSS Modules 与 --dsw-* 变量，不依赖全局样式重置，
 * 同时适用于管理端、认证页与 DSH 面板。React 18 统一使用 forwardRef。
 */
export const FieldGroup = React.forwardRef(function FieldGroup(
  { className, ...props }: React.ComponentPropsWithoutRef<'div'>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return <div ref={ref} data-slot="field-group" className={clsx(css.group, className)} {...props} />
})

export const Field = React.forwardRef(function Field(
  { className, ...props }: React.ComponentPropsWithoutRef<'div'>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return <div ref={ref} data-slot="field" className={clsx(css.field, className)} {...props} />
})

export const FieldLabel = React.forwardRef(function FieldLabel(
  { className, ...props }: React.ComponentPropsWithoutRef<'label'>,
  ref: React.ForwardedRef<HTMLLabelElement>,
) {
  return <label ref={ref} data-slot="field-label" className={clsx(css.label, className)} {...props} />
})

export const FieldDescription = React.forwardRef(function FieldDescription(
  { className, ...props }: React.ComponentPropsWithoutRef<'p'>,
  ref: React.ForwardedRef<HTMLParagraphElement>,
) {
  return <p ref={ref} data-slot="field-description" className={clsx(css.description, className)} {...props} />
})

export const FieldError = React.forwardRef(function FieldError(
  { className, children, ...props }: React.ComponentPropsWithoutRef<'p'>,
  ref: React.ForwardedRef<HTMLParagraphElement>,
) {
  if (!children) return null
  return (
    <p ref={ref} role="alert" data-slot="field-error" className={clsx(css.error, className)} {...props}>
      {children}
    </p>
  )
})

/** 中间带文字的分隔线，例如「其他登录方式」。 */
export const FieldSeparator = React.forwardRef(function FieldSeparator(
  { children, className, ...props }: React.ComponentPropsWithoutRef<'div'>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  return (
    <div ref={ref} data-slot="field-separator" className={clsx(css.separatorRow, className)} {...props}>
      <Separator className={css.separatorLine} />
      {children && <span className={css.separatorText}>{children}</span>}
      <Separator className={css.separatorLine} />
    </div>
  )
})
