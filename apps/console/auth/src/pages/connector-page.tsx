import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { PasswordForm, type Credentials, type SubmitResult } from '@jx/auth-password'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import type { ConnectorFlow } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { parseFlowId, validateReturnUrl } from '../lib/entry.ts'
import { describeError, errorAction, isAbort } from '../lib/errors.ts'
import { navigation } from '../lib/navigation.ts'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import type { MessageKey } from '../i18n/messages.ts'

/** 流程出错时的错误码到文案；认不出的用通用的一句。 */
const FLOW_ERRORS: Partial<Record<string, MessageKey>> = {
  AUTH_CONNECTOR_DENIED: 'error.connectorDenied',
  AUTH_CONNECTOR_STATE_INVALID: 'error.connectorState',
  AUTH_BINDING_EXPIRED: 'error.bindingExpired',
  AUTH_BINDING_CONFLICT: 'error.bindingConflict',
  GATEWAY_TIMEOUT: 'error.unavailable',
  BAD_GATEWAY: 'error.unavailable',
}

type Phase =
  | { name: 'loading' }
  | { name: 'flow'; flow: ConnectorFlow }
  | { name: 'failed'; message: MessageKey; detail?: MessageKey }
  | { name: 'cancelled' }
  | { name: 'leaving' }

/**
 * /login/connector/{connectorId}?flow=：单点登录的上游回调由身份服务处理完，302 到这里。按流程的 next 推进：
 *
 *   - wait：上游还在处理，每 1.5 秒再读一次；
 *   - bind：上游身份还没绑定账号。没验证过的先用这家企业的账号密码验证（signin），再选「绑定到已验证账号」或
 *     （租户允许时）「创建新账号并绑定」，也可以放弃；绑定成功的响应不带去处，所以再读一次流程拿到回去的地址；
 *   - done：回到流程里的 return_url（校验过的授权请求）；
 *   - error、restart、读不到（不是发起它的浏览器、流程不存在）：出错，请人回到应用重新登录。
 */
export function ConnectorPage({ connectorId, pollInterval = 1500 }: { connectorId: string; pollInterval?: number }) {
  const { t } = useI18n()
  const api = useApi()
  const flowId = useMemo(() => parseFlowId(window.location.search), [])
  const [phase, setPhase] = useState<Phase>(flowId ? { name: 'loading' } : { name: 'failed', message: 'connector.failed' })
  const [stepError, setStepError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inflight = useRef<AbortController | null>(null)
  useDocumentTitle('connector.title')

  /** 按读到的流程决定下一步。 */
  const settle = useCallback((flow: ConnectorFlow | null) => {
    if (flow === null || flow.connector.id !== connectorId) return setPhase({ name: 'failed', message: 'connector.failed' })
    if (flow.next === 'restart') return setPhase({ name: 'failed', message: 'connector.restart' })
    if (flow.next === 'error') return setPhase({ name: 'failed', message: 'connector.failed', ...(flow.errorCode && FLOW_ERRORS[flow.errorCode] ? { detail: FLOW_ERRORS[flow.errorCode] } : {}) })
    if (flow.next === 'done') {
      const back = flow.returnUrl ? validateReturnUrl(flow.returnUrl, window.location.origin) : null
      if (!back) return setPhase({ name: 'failed', message: 'connector.failed' })
      setPhase({ name: 'leaving' })
      navigation.assign(back.returnUrl)
      return
    }
    setPhase({ name: 'flow', flow })
  }, [connectorId])

  const read = useCallback((id: string) => {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    api.readFlow(id, controller.signal).then(flow => {
      if (controller.signal.aborted) return
      settle(flow)
      if (flow?.next === 'wait' && flow.connector.id === connectorId) timer.current = setTimeout(() => read(id), pollInterval)
    }, (error: unknown) => {
      if (controller.signal.aborted || isAbort(error)) return
      setPhase({ name: 'failed', message: 'connector.failed' })
    })
  }, [api, connectorId, pollInterval, settle])

  useEffect(() => {
    if (flowId) read(flowId)
    return () => {
      inflight.current?.abort()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [flowId, read])

  const verify = async (flow: ConnectorFlow, credentials: Credentials): Promise<SubmitResult> => {
    setStepError(null)
    try {
      settle(await api.flowSignIn({ flow: flow.flow, ...credentials }))
      return { clearPassword: false }
    } catch (error) {
      setStepError(error)
      return { clearPassword: errorAction(error) === 'retype-password' }
    }
  }

  const bind = async (flow: ConnectorFlow, mode: 'link' | 'create' | 'cancel') => {
    if (busy) return
    setBusy(true)
    setStepError(null)
    try {
      const result = await api.flowBind({ flow: flow.flow, mode })
      if (result === 'cancelled') setPhase({ name: 'cancelled' })
      else read(flow.flow)
    } catch (error) {
      if (errorAction(error) === 'restart') setPhase({ name: 'failed', message: 'connector.failed', detail: 'error.bindingExpired' })
      else setStepError(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      {phase.name === 'loading' && <Waiting message={t('connector.loading')} />}
      {phase.name === 'leaving' && <Waiting message={t('connector.done')} />}
      {phase.name === 'flow' && phase.flow.next === 'wait' && <Waiting message={t('connector.waiting')} />}
      {phase.name === 'flow' && phase.flow.next === 'bind' && (
        // 验证过身份以后换一批按钮：换 key 让标题重新拿到焦点，原来的提交按钮没了，焦点不至于掉到页面上。
        <Bind key={phase.flow.binding?.verified || phase.flow.binding?.account ? 'choose' : 'verify'} flow={phase.flow} busy={busy} error={stepError ? describeError(stepError, t) : null} onVerify={verify} onBind={bind} connectorId={connectorId} />
      )}
      {phase.name === 'cancelled' && (
        <section aria-labelledby="connector-heading" className="jx-stack-md" data-testid="identity-connector-cancelled">
          <ViewHeading id="connector-heading">{t('connector.title')}</ViewHeading>
          <p className="jx-muted-copy jx-small-copy">{t('connector.cancelled')}</p>
        </section>
      )}
      {phase.name === 'failed' && (
        <section aria-labelledby="connector-heading" className="jx-stack-md" data-testid="identity-connector-error">
          <ViewHeading id="connector-heading">{t('connector.failedHeading')}</ViewHeading>
          <ErrorAlert message={phase.detail ? `${t(phase.detail)} ${t(phase.message)}` : t(phase.message)} />
        </section>
      )}
    </AuthLayout>
  )
}

function Waiting({ message }: { message: string }) {
  const { t } = useI18n()
  return (
    <section aria-labelledby="connector-heading" className="jx-stack-md">
      <ViewHeading id="connector-heading" focusOnMount={false}>{t('connector.title')}</ViewHeading>
      <BusyLine message={message} />
    </section>
  )
}

function Bind({ flow, busy, error, onVerify, onBind, connectorId }: {
  flow: ConnectorFlow
  busy: boolean
  error: string | null
  onVerify: (flow: ConnectorFlow, credentials: Credentials) => Promise<SubmitResult>
  onBind: (flow: ConnectorFlow, mode: 'link' | 'create' | 'cancel') => Promise<void>
  connectorId: string
}) {
  const { t } = useI18n()
  const translate = useCallback((key: string, values?: Record<string, string | number>) => t(key as MessageKey, values), [t])
  const binding = flow.binding
  const external = binding?.external.displayName ?? binding?.external.email ?? binding?.external.username ?? flow.connector.displayName ?? connectorId
  const needsVerification = binding !== null && !binding.verified && binding.account === null
  return (
    <section aria-labelledby="bind-heading" className="jx-stack-lg" data-testid="identity-connector-bind">
      <div className="jx-stack-sm">
        <ViewHeading id="bind-heading">{t('connector.bindHeading')}</ViewHeading>
        <p className="jx-muted-copy jx-small-copy">{t('connector.bindDescription', { name: external })}</p>
      </div>
      {error && <ErrorAlert message={error} />}
      {needsVerification ? (
        <>
          <p className="jx-body-copy jx-small-copy">{t('connector.verifyHint')}</p>
          <PasswordForm t={translate} onSubmit={credentials => onVerify(flow, credentials)} />
          {binding.allowJit && (
            <Button variant="outline" className="jx-auth-submit" disabled={busy} onClick={() => void onBind(flow, 'create')}>
              {t('connector.create')}
            </Button>
          )}
        </>
      ) : (
        <div className="jx-stack-sm">
          {binding?.account && (
            <Button variant="primary" className="jx-auth-submit" disabled={busy} onClick={() => void onBind(flow, 'link')}>
              {binding.account.displayName ? t('connector.linkTo', { name: binding.account.displayName }) : t('connector.link')}
            </Button>
          )}
          {binding?.allowJit && (
            <Button variant="outline" className="jx-auth-submit" disabled={busy} onClick={() => void onBind(flow, 'create')}>
              {t('connector.create')}
            </Button>
          )}
        </div>
      )}
      <Button variant="ghost" className="jx-self-start" disabled={busy} onClick={() => void onBind(flow, 'cancel')}>
        {t('connector.cancel')}
      </Button>
    </section>
  )
}
