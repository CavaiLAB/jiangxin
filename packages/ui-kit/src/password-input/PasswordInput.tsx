import * as React from 'react'
import clsx from 'clsx'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './PasswordInput.module.css'

export interface PasswordInputProps extends Omit<React.ComponentPropsWithoutRef<'input'>, 'type'> {
  /** 切换按钮固定读屏名，如「显示密码」，按下态由 aria-pressed 表达。 */
  readonly showLabel: string
  /** 大写锁定提示文案；省略时不提示。 */
  readonly capsLockLabel?: string
  /** 受控：明文显示状态。 */
  readonly visible?: boolean
  readonly onVisibleChange?: (visible: boolean) => void
}

/**
 * 密码输入框（DSH 规范）：底层复用 DSH Input，附带显示切换开关与大写锁定提示。
 */
export const PasswordInput = React.forwardRef(function PasswordInput(
  {
    className, showLabel, capsLockLabel, visible: controlled, onVisibleChange,
    onKeyDown, onKeyUp, onBlur, id, ...props
  }: PasswordInputProps,
  ref: React.ForwardedRef<HTMLInputElement>,
) {
  const [uncontrolled, setUncontrolled] = React.useState(false)
  const visible = controlled ?? uncontrolled
  const [capsLock, setCapsLock] = React.useState(false)
  const generated = React.useId()
  const inputId = id ?? generated
  const hintId = `${inputId}-caps`

  const toggle = () => {
    const next = !visible
    if (controlled === undefined) setUncontrolled(next)
    onVisibleChange?.(next)
  }

  const watchCapsLock = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof event.getModifierState === 'function') setCapsLock(event.getModifierState('CapsLock'))
  }

  const describedBy = [props['aria-describedby'], capsLock && capsLockLabel ? hintId : undefined].filter(Boolean).join(' ') || undefined

  return (
    <div className={css.root} data-slot="password-input">
      <div className={css.box}>
        <Input
          ref={ref}
          id={inputId}
          type={visible ? 'text' : 'password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={clsx(css.input, className)}
          onKeyDown={(event) => { watchCapsLock(event); onKeyDown?.(event) }}
          onKeyUp={(event) => { watchCapsLock(event); onKeyUp?.(event) }}
          onBlur={(event) => { setCapsLock(false); onBlur?.(event) }}
          {...props}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          aria-label={showLabel}
          aria-pressed={visible}
          aria-controls={inputId}
          onClick={toggle}
          disabled={props.disabled}
          className={css.toggle}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>
      {capsLock && capsLockLabel && (
        <p id={hintId} role="status" className={css.capsLock}>
          {capsLockLabel}
        </p>
      )}
    </div>
  )
})
