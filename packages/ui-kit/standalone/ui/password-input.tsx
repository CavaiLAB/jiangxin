import * as React from "react"
import { Eye, EyeOff } from "lucide-react"
import { cn } from "cn"
import { Input } from "./input.tsx"

/*
 * 密码输入框：输入框加一个「显示密码」的切换按钮。手写，不是 shadcn 生成的。
 *
 *   - 切换按钮是开关（aria-pressed），名字固定是调用方给的 showLabel，按下时读屏念「已按下」；
 *     不在按下时换名字，换名字加 aria-pressed 会让读屏念成相反的意思；
 *   - 按钮可以用 Tab 走到，按钮的点击区 40×40px，落在输入框右侧；
 *   - 大写锁定打开时，在输入框下方显示调用方给的 capsLockLabel（role="status"），只在键盘事件里判断，不轮询；
 *   - 提交以后要不要恢复成隐藏，由调用方决定：传 visible 和 onVisibleChange 受控即可；
 *   - React 18：forwardRef，ref 交给里面的输入框。
 */

interface PasswordInputProps extends Omit<React.ComponentProps<"input">, "type"> {
  /** 切换按钮的名字，如「显示密码」。 */
  showLabel: string
  /** 大写锁定打开时的提示，如「大写锁定已打开」。不给就不提示。 */
  capsLockLabel?: string
  /** 受控：密码是否以明文显示。 */
  visible?: boolean
  onVisibleChange?: (visible: boolean) => void
}

const PasswordInput = React.forwardRef(function PasswordInput(
  { className, showLabel, capsLockLabel, visible: controlled, onVisibleChange, onKeyDown, onKeyUp, onBlur, id, ...props }: PasswordInputProps,
  ref: React.ForwardedRef<HTMLInputElement>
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
    if (typeof event.getModifierState === "function") setCapsLock(event.getModifierState("CapsLock"))
  }
  const describedBy = [props["aria-describedby"], capsLock && capsLockLabel ? hintId : undefined].filter(Boolean).join(" ") || undefined
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Input
          ref={ref}
          id={inputId}
          type={visible ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={cn("pr-11", className)}
          onKeyDown={event => { watchCapsLock(event); onKeyDown?.(event) }}
          onKeyUp={event => { watchCapsLock(event); onKeyUp?.(event) }}
          onBlur={event => { setCapsLock(false); onBlur?.(event) }}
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
          className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-md text-muted-foreground transition-colors duration-150 ease-standard hover:text-foreground focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-[18px]"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>
      {capsLock && capsLockLabel && (
        <p id={hintId} role="status" className="text-sm text-warning">
          {capsLockLabel}
        </p>
      )}
    </div>
  )
})

export { PasswordInput, type PasswordInputProps }
