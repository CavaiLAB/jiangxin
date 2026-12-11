import * as React from 'react'
import clsx from 'clsx'
import css from './FormInput.module.css'

export interface FormInputProps extends Omit<React.ComponentPropsWithoutRef<'input'>, 'prefix'> {
  /** 前置图标（搜索框等复合态时启用一体式外框）。 */
  readonly leadingIcon?: React.ReactNode
  /** 前置贴边文本或标签段（如协议头 https://）。 */
  readonly addonBefore?: React.ReactNode
  /** 后置贴边单位或标签段（参照 JNPF InputNumber / Input addonAfter，如「级」「分钟」「天」）。 */
  readonly addonAfter?: React.ReactNode
  /** 输入框内部右侧内嵌动作区（如 Combobox 下拉箭头或清空按钮）。 */
  readonly trailingAction?: React.ReactNode
  /** 复合模式下附加到外框容器的类名。 */
  readonly groupClassName?: string
}

/**
 * 统一企业表单单行输入控件（参照 JNPF Input / InputGroup 架构）：
 * - 纯文本输入态（无前后缀/图标）直接渲染单层原生 `<input data-slot="form-input">`，彻底杜绝 `span > input` 双层框体冲突；
 * - 带前置图标、单位段或右侧内嵌按钮时渲染 `<div data-slot="form-input-group">`，由外框承担唯一一层边框与焦点光晕，内部 input 永久无边框与无 outline。
 */
export const FormInput = React.forwardRef(function FormInput(
  {
    leadingIcon,
    addonBefore,
    addonAfter,
    trailingAction,
    groupClassName,
    className,
    ...rest
  }: FormInputProps,
  ref: React.ForwardedRef<HTMLInputElement>,
) {
  const isCompound = leadingIcon != null || addonBefore != null || addonAfter != null || trailingAction != null
  if (!isCompound) {
    return (
      <input
        ref={ref}
        data-slot="form-input"
        className={clsx(css.input, className)}
        {...rest}
      />
    )
  }

  const invalid = rest['aria-invalid'] === true || rest['aria-invalid'] === 'true'
  return (
    <div
      data-slot="form-input-group"
      data-disabled={rest.disabled ? 'true' : undefined}
      data-invalid={invalid ? 'true' : undefined}
      className={clsx(css.group, groupClassName, className)}
    >
      {addonBefore != null && <span className={css.addonBefore}>{addonBefore}</span>}
      {leadingIcon != null && (
        <span className={css.leadingIcon} aria-hidden="true">
          {leadingIcon}
        </span>
      )}
      <input
        ref={ref}
        data-slot="form-input-inner"
        className={css.inner}
        {...rest}
      />
      {trailingAction != null && <span className={css.trailingAction}>{trailingAction}</span>}
      {addonAfter != null && (
        <span className={css.addonAfter} aria-hidden="true">
          {addonAfter}
        </span>
      )}
    </div>
  )
})
