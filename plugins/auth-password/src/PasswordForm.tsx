import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthTranslate } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, PasswordInput, Spinner } from '@jx/ui-kit'

export interface Credentials {
  identifier: string
  password: string
}

/** 提交以后表单要做的事：密码错了就清掉密码、焦点回到密码框。 */
export interface SubmitResult {
  clearPassword: boolean
}

/**
 * 账号密码表单：账号登录渠道和单点登录落点的「先验证身份」共用。
 *
 *   - 两个字段都必填，空着提交时就近显示错误并把焦点移过去，不发请求；
 *   - 提交时把「显示密码」恢复成隐藏；
 *   - 密码框不受控：值只在输入框自己身上，提交时从 ref 读，要清空时直接写空。受控的输入框会被 React 把值同步成
 *     DOM 上的 value 属性，密码就以明文出现在页面结构里；不受控时不会。提交完不管成败都不存到别处；离开这个视图
 *     组件卸载，密码随之丢掉；
 *   - 不做「记住账号」：账号和密码都不落到本机存储。
 *
 * compact 是紧凑排版（客户端登录窗口里的卡片）：两个框是填充式、标题只给读屏，不显示账号的说明；登录按钮要
 * accepted（勾上了协议或者没配协议）才能点，按钮下面接 after（协议勾选框）。
 */
export function PasswordForm({ t, onSubmit, autoFocus = false, testId, compact }: {
  t: AuthTranslate
  onSubmit: (credentials: Credentials) => Promise<SubmitResult>
  autoFocus?: boolean
  testId?: string
  compact?: { readonly accepted: boolean; readonly after?: ReactNode }
}) {
  const id = useId()
  const identifierRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [identifier, setIdentifier] = useState('')
  const [visible, setVisible] = useState(false)
  const [missing, setMissing] = useState({ identifier: false, password: false })
  const [busy, setBusy] = useState(false)
  const ids = {
    identifier: `${id}-identifier`,
    password: `${id}-password`,
    hint: `${id}-identifier-hint`,
    identifierError: `${id}-identifier-error`,
    passwordError: `${id}-password-error`,
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || (compact && !compact.accepted)) return
    const password = passwordRef.current?.value ?? ''
    const next = { identifier: identifier.trim() === '', password: password === '' }
    setMissing(next)
    if (next.identifier) return identifierRef.current?.focus()
    if (next.password) return passwordRef.current?.focus()
    setBusy(true)
    setVisible(false)
    try {
      const result = await onSubmit({ identifier: identifier.trim(), password })
      const field = passwordRef.current
      if (result.clearPassword && field) {
        field.value = ''
        field.focus()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form noValidate onSubmit={event => void submit(event)} aria-busy={busy} data-testid={testId} className={compact ? 'jx-cc-form' : 'jx-auth-form'}>
      <FieldGroup className={compact ? 'jx-cc-fields' : undefined}>
        <Field>
          <FieldLabel htmlFor={ids.identifier} className={compact ? 'jx-sr-only' : undefined}>{t('login.identifier')}</FieldLabel>
          <Input
            ref={identifierRef}
            id={ids.identifier}
            name="identifier"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus={autoFocus}
            className={compact ? 'jx-cc-input' : 'jx-auth-input'}
            placeholder={compact ? t('login.identifier') : undefined}
            value={identifier}
            aria-invalid={missing.identifier || undefined}
            aria-describedby={missing.identifier ? ids.identifierError : compact ? undefined : ids.hint}
            onChange={event => {
              setIdentifier(event.currentTarget.value)
              if (event.currentTarget.value.trim()) setMissing(value => ({ ...value, identifier: false }))
            }}
          />
          {missing.identifier
            ? <FieldError id={ids.identifierError}>{t('login.identifierRequired')}</FieldError>
            : !compact && <FieldDescription id={ids.hint}>{t('login.identifierHint')}</FieldDescription>}
        </Field>
        <Field>
          <FieldLabel htmlFor={ids.password} className={compact ? 'jx-sr-only' : undefined}>{t('login.password')}</FieldLabel>
          <PasswordInput
            ref={passwordRef}
            id={ids.password}
            name="password"
            autoComplete="current-password"
            className={compact ? 'jx-cc-input' : 'jx-auth-input'}
            placeholder={compact ? t('login.password') : undefined}
            visible={visible}
            onVisibleChange={setVisible}
            showLabel={t('login.showPassword')}
            capsLockLabel={t('login.capsLock')}
            aria-invalid={missing.password || undefined}
            aria-describedby={missing.password ? ids.passwordError : undefined}
            onChange={event => {
              if (event.currentTarget.value) setMissing(value => (value.password ? { ...value, password: false } : value))
            }}
          />
          {missing.password && <FieldError id={ids.passwordError}>{t('login.passwordRequired')}</FieldError>}
        </Field>
      </FieldGroup>
      <Button type="submit" variant="primary" className={compact ? 'jx-cc-primary' : 'jx-auth-submit'} disabled={busy || (compact !== undefined && !compact.accepted)}>
        {busy && <Spinner />}
        {t('login.submit')}
      </Button>
      <span role="status" className="jx-sr-only">{busy ? t('login.submitting') : ''}</span>
      {compact?.after}
    </form>
  )
}
