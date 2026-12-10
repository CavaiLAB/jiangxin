import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription } from '@jx/ui-kit'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import type { ConsentDecision, ConsentRequest } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { loginPageUrl, parseAuthorizeEntry, parseFlowId, type AuthorizeEntry } from '../lib/entry.ts'
import { describeError, errorAction, isAbort } from '../lib/errors.ts'
import { IdentityApiError } from '../lib/api.ts'
import { navigation } from '../lib/navigation.ts'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { InvalidEntry } from './invalid-entry.tsx'

/**
 * /login/consent?flow=&return_url=：桌面端这类装在电脑上的应用发起登录时，身份服务每次都先把人带到这里，
 * 点了「允许」才签发；浏览器里已经登录也一样。
 *
 * 打开先读这一次请求（GET /connect/consent?flow=），显示是哪个应用、登录的是谁、进的是哪个工作空间、登录结果交给谁。
 * 这些都是身份服务给的：应用的名字取自它在身份服务上的登记，地址里的任何文字都不显示。
 * 「允许」「拒绝」各提交一次决定（POST，带防伪令牌），然后回到 return_url：允许则身份服务签发，拒绝则它把拒绝带回应用。
 * 决定只交给身份服务，不写进地址，页面也不记。
 *
 *   - 两个按钮都不预先聚焦：换到这个视图时焦点在标题上，直接按回车不会提交任何决定；
 *   - 没有「以后不再问」，每次登录都要确认；
 *   - 读不到这一次请求（过期、已经处理过、不是这个浏览器的会话发起的）：说明已失效，请人回到应用重新发起，不给跳转；
 *   - 账号 Cookie 失效（401）：换到登录页，登录完回到同一个授权请求，身份服务会重新带到这里。
 */
export function ConsentPage() {
  const entry = useMemo(() => parseAuthorizeEntry(window.location.search, window.location.origin), [])
  const flow = useMemo(() => parseFlowId(window.location.search), [])
  if (!entry || !flow) return <InvalidEntry />
  return <ConsentFlow entry={entry} flow={flow} />
}

type Phase =
  | { name: 'loading' }
  | { name: 'ready'; request: ConsentRequest }
  | { name: 'gone' }
  | { name: 'failed' }
  | { name: 'leaving'; message: 'consent.allowed' | 'consent.denied' | 'select.toLogin' }

/** 记录读不到：身份服务对过期、已经处理过、别的会话发起的请求一律回 404。 */
function isGone(error: unknown): boolean {
  return error instanceof IdentityApiError && error.status === 404
}

export function ConsentFlow({ entry, flow }: { entry: AuthorizeEntry; flow: string }) {
  const { t } = useI18n()
  const api = useApi()
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [busy, setBusy] = useState<ConsentDecision | null>(null)
  // 存错误本身，渲染时再按当前语言出文案：中途换语言，提示也跟着换。
  const [stepError, setStepError] = useState<unknown>(null)
  const inflight = useRef<AbortController | null>(null)
  useDocumentTitle('consent.title')

  const toLogin = useCallback(() => {
    setPhase({ name: 'leaving', message: 'select.toLogin' })
    navigation.replace(loginPageUrl(entry.returnUrl))
  }, [entry.returnUrl])

  const load = useCallback(() => {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setPhase({ name: 'loading' })
    setStepError(null)
    api.readConsent(flow, controller.signal).then(request => {
      if (controller.signal.aborted) return
      // 请求里的应用要和回去的授权请求是同一个；对不上就当作读不到。
      setPhase(request && request.client.id === entry.clientId ? { name: 'ready', request } : { name: 'gone' })
    }, (error: unknown) => {
      if (controller.signal.aborted || isAbort(error)) return
      if (errorAction(error) === 'reauthenticate') toLogin()
      else setPhase({ name: 'failed' })
    })
  }, [api, entry.clientId, flow, toLogin])

  // 只在打开时读一次（load 不随语言变）；重试由按钮触发。
  useEffect(() => {
    load()
    return () => inflight.current?.abort()
  }, [load])

  const decide = async (decision: ConsentDecision) => {
    if (busy) return
    setBusy(decision)
    setStepError(null)
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    try {
      await api.decideConsent({ flow, decision }, controller.signal)
      setPhase({ name: 'leaving', message: decision === 'allow' ? 'consent.allowed' : 'consent.denied' })
      navigation.assign(entry.returnUrl)
    } catch (error) {
      if (isAbort(error)) return
      setBusy(null)
      if (isGone(error)) setPhase({ name: 'gone' })
      else if (errorAction(error) === 'reauthenticate') toLogin()
      else setStepError(error)
    }
  }

  if (phase.name === 'ready') {
    const { request } = phase
    return (
      <AuthLayout width="wide" compact={entry.compact}>
        <section aria-labelledby="consent-heading" className="jx-stack-lg" data-testid="identity-consent">
          <div className="jx-stack-sm">
            <ViewHeading id="consent-heading">{t('consent.heading')}</ViewHeading>
            <p className="jx-body-copy">{t('consent.request', { client: request.client.name })}</p>
          </div>
          {stepError !== null && <ErrorAlert message={describeError(stepError, t)} />}
          <dl className="jx-consent-facts">
            <dt>{t('consent.app')}</dt>
            <dd>{request.client.name}</dd>
            {(request.accountName || request.email) && (
              <>
                <dt>{t('consent.account')}</dt>
                <dd>{[request.accountName, request.email === request.accountName ? null : request.email].filter(Boolean).join(' · ')}</dd>
              </>
            )}
            {(request.platform || request.tenantName || request.workspaceName) && (
              <>
                <dt>{t(!request.platform && request.tenantName ? 'organization.tenant' : 'consent.workspace')}</dt>
                <dd>{request.platform ? t('consent.platform') : request.tenantName ?? request.workspaceName}</dd>
              </>
            )}
            {request.organizationName && <><dt>{t('consent.organization')}</dt><dd>{request.organizationName}</dd></>}
            {request.positionName && <><dt>{t('consent.position')}</dt><dd>{request.positionName}</dd></>}
            {request.redirect && (
              <>
                <dt>{t('consent.destination')}</dt>
                <dd>{request.redirect.loopback ? t('consent.loopback', { host: request.redirect.host }) : request.redirect.host}</dd>
              </>
            )}
          </dl>
          <Notice tone="warning" role="note">
            <CircleAlert aria-hidden="true" />
            <NoticeDescription>{t('consent.warning')}</NoticeDescription>
          </Notice>
          <div className="jx-actions-row">
            <Button variant="outline" disabled={busy !== null} onClick={() => void decide('deny')}>{t('consent.deny')}</Button>
            <Button variant="primary" disabled={busy !== null} onClick={() => void decide('allow')}>{t('consent.allow')}</Button>
          </div>
          <p className="jx-muted-copy jx-small-copy">{t('consent.everyTime')}</p>
        </section>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout width="wide" compact={entry.compact}>
      <section aria-labelledby="consent-heading" className="jx-stack-md" data-testid={phase.name === 'gone' ? 'identity-consent-gone' : undefined}>
        <ViewHeading id="consent-heading" focusOnMount={phase.name === 'gone'} key={phase.name === 'gone' ? 'gone' : 'pending'}>
          {t(phase.name === 'gone' ? 'consent.goneHeading' : 'consent.heading')}
        </ViewHeading>
        {phase.name === 'loading' && <BusyLine message={t('consent.loading')} />}
        {phase.name === 'leaving' && <BusyLine message={t(phase.message)} />}
        {phase.name === 'gone' && <p className="jx-muted-copy jx-small-copy">{t('consent.gone')}</p>}
        {phase.name === 'failed' && (
          <>
            <ErrorAlert message={t('consent.loadFailed')} />
            <div className="jx-actions-row">
              <Button variant="outline" onClick={load}>{t('consent.retry')}</Button>
            </div>
          </>
        )}
      </section>
    </AuthLayout>
  )
}
