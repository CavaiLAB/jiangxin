import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import { TenantChooser } from '../components/tenant-chooser.tsx'
import { onlyPendingWorkspaces, type LoginTicket, type WorkspaceChoice } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { loginPageUrl, parseAuthorizeEntry, type AuthorizeEntry } from '../lib/entry.ts'
import { describeError, errorAction, isAbort } from '../lib/errors.ts'
import { navigation } from '../lib/navigation.ts'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { InvalidEntry } from './invalid-entry.tsx'

/**
 * /login/select-tenant?return_url=：应用里切换工作空间时，授权请求带 prompt=select_account、账号 Cookie 还有效，
 * 身份服务把人带到这里。
 *
 * 打开先调 POST /session/switch 换一张选择票据，列出可选的工作空间；账号 Cookie 已失效（401）就换到登录页，
 * 登录完成后仍回到同一个授权请求。选了以后 POST /login/select 换会话，回到 return_url 签新的授权码。
 * 「取消」直接回到 return_url：当前的会话不变，应用拿到的还是原来的工作空间。
 */
export function SelectTenantPage() {
  const entry = useMemo(() => parseAuthorizeEntry(window.location.search, window.location.origin), [])
  if (!entry) return <InvalidEntry />
  return <SwitchFlow entry={entry} />
}

type Phase =
  | { name: 'loading' }
  | { name: 'choose'; ticket: LoginTicket; choices: readonly WorkspaceChoice[] }
  | { name: 'failed' }
  | { name: 'leaving'; message: 'select.toLogin' | 'login.redirecting' }

export function SwitchFlow({ entry }: { entry: AuthorizeEntry }) {
  const { t } = useI18n()
  const api = useApi()
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [busyKey, setBusyKey] = useState<string | null>(null)
  // 选择上方的提示：这一步的错误，或者「选择已过期」（票据失效，已经重取票据、重新列出了选项）。
  // 存错误本身，渲染时再按当前语言出文案：中途换语言，提示也跟着换。
  const [stepError, setStepError] = useState<{ kind: 'error'; error: unknown } | { kind: 'expired' } | null>(null)
  const inflight = useRef<AbortController | null>(null)
  useDocumentTitle('select.title')

  const load = useCallback(() => {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setPhase({ name: 'loading' })
    // 重新取票据、重新列选项：上一次的提示不留到新的选项上。
    setStepError(null)
    api.beginSwitch(controller.signal).then(outcome => {
      if (controller.signal.aborted) return
      if (outcome.kind === 'select') setPhase({ name: 'choose', ticket: outcome.ticket, choices: outcome.choices })
      else setPhase({ name: 'failed' })
    }, (error: unknown) => {
      if (controller.signal.aborted || isAbort(error)) return
      if (errorAction(error) === 'reauthenticate') {
        setPhase({ name: 'leaving', message: 'select.toLogin' })
        navigation.replace(loginPageUrl(entry.returnUrl))
        return
      }
      setPhase({ name: 'failed' })
    })
  }, [api, entry.returnUrl])

  // 只在打开时取一次（load 不随语言变）；重试由按钮触发。
  useEffect(() => {
    load()
    return () => inflight.current?.abort()
  }, [load])

  const cancel = <Button variant="ghost" onClick={() => navigation.assign(entry.returnUrl)}>{t('select.cancel')}</Button>

  if (phase.name === 'choose') {
    const choose = async (choice: WorkspaceChoice) => {
      if (choice.pending) return
      setBusyKey(choice.key)
      setStepError(null)
      inflight.current?.abort()
      const controller = new AbortController()
      inflight.current = controller
      try {
        const outcome = await api.select({ ticket: phase.ticket, membershipId: choice.membershipId }, controller.signal)
        if (outcome.kind !== 'authenticated') throw new Error('选择以后没有建立会话')
        setPhase({ name: 'leaving', message: 'login.redirecting' })
        navigation.assign(entry.returnUrl)
      } catch (error) {
        if (isAbort(error)) return
        setBusyKey(null)
        // 票据失效（停留太久）：重新取一张、重新列出选项，提示重新选。
        if (errorAction(error) === 'restart') {
          load()
          setStepError({ kind: 'expired' })
          return
        }
        if (errorAction(error) === 'reauthenticate') {
          setPhase({ name: 'leaving', message: 'select.toLogin' })
          navigation.replace(loginPageUrl(entry.returnUrl))
          return
        }
        setStepError({ kind: 'error', error })
      }
    }
    return (
      <AuthLayout width="wide" compact={entry.compact || (onlyPendingWorkspaces(phase.choices) && 'web')}>
        <TenantChooser
          choices={phase.choices}
          busyKey={busyKey}
          error={stepError?.kind === 'expired' ? t('select.expired') : stepError ? describeError(stepError.error, t) : null}
          onChoose={choice => void choose(choice)}
          onRecheck={load}
          onSwitchAccount={() => navigation.replace(loginPageUrl(entry.returnUrl))}
          actions={cancel}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout width="wide" compact={entry.compact}>
      <section aria-labelledby="switch-heading" className="jx-stack-lg">
        <ViewHeading id="switch-heading" focusOnMount={false}>{t('select.heading')}</ViewHeading>
        {phase.name === 'loading' && <BusyLine message={t('select.loading')} />}
        {phase.name === 'leaving' && <BusyLine message={t(phase.message)} />}
        {phase.name === 'failed' && (
          <>
            <ErrorAlert message={t('select.switchFailed')} />
            <div className="jx-actions-row">
              <Button variant="outline" onClick={load}>{t('select.retry')}</Button>
              {cancel}
            </div>
          </>
        )}
      </section>
    </AuthLayout>
  )
}
