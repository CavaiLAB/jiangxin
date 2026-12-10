import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import { InviteForm } from '../components/invite-form.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { IdentityApiError, invitationEventsPath, type InvitationSummary, type SubmittedInvitation } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { LOGIN_PATH, loginPageUrl, parseAuthorizeEntry, parseInvitationToken } from '../lib/entry.ts'
import { describeError, isAbort } from '../lib/errors.ts'

const EMPTY_INVITATION: InvitationSummary = { status: 'invalid', tenantName: null, organizationName: null, positionName: null, lockedEmail: null, application: null }

export function InvitePage() {
  const { t } = useI18n()
  const { search, origin } = window.location
  const token = parseInvitationToken(search)
  const entry = parseAuthorizeEntry(search, origin)
  useDocumentTitle('invite.title')
  return (
    <AuthLayout width="focused" compact="web">
      {token ? <InvitationFlow key={token} token={token} loginUrl={entry ? loginPageUrl(entry.returnUrl) : null} /> : (
        <section className="jx-invite jx-stack-sm" aria-labelledby="invite-heading">
          <ViewHeading id="invite-heading">{t('invite.invalid')}</ViewHeading>
          <p className="jx-invite-hint">{t('invite.askAgain')}</p>
        </section>
      )}
    </AuthLayout>
  )
}

function InvitationFlow({ token, loginUrl }: { token: string; loginUrl: string | null }) {
  const { t } = useI18n()
  const { getInvitation, sendInvitationCode, submitInvitationApplication } = useApi()
  const [summary, setSummary] = useState<InvitationSummary | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [connected, setConnected] = useState(false)
  const inflight = useRef<AbortController | null>(null)

  const refresh = useCallback(async (quiet = false) => {
    if (!getInvitation || inflight.current) return
    const controller = new AbortController()
    inflight.current = controller
    if (!quiet) {
      setRefreshing(true)
      setLoadError(null)
    }
    try {
      const next = await getInvitation(token, controller.signal)
      if (controller.signal.aborted) return
      setLoadError(null)
      setSummary(current => {
        if (current?.status !== 'pending_approval') return next
        // 审批处理中，摘要可能暂未同步已提交的申请。保留已确认的提交结果与详情。
        if (next.status === 'ready') return current
        return { ...next, application: next.application ?? current.application }
      })
    } catch (error) {
      if (controller.signal.aborted || isAbort(error)) return
      if (error instanceof IdentityApiError && (error.status === 404 || error.status === 410)) {
        setSummary({ ...EMPTY_INVITATION, status: error.status === 410 ? 'expired' : 'invalid' })
      } else if (!quiet) setLoadError(error)
    } finally {
      if (inflight.current === controller) {
        inflight.current = null
        setRefreshing(false)
      }
    }
  }, [getInvitation, token])

  const cancelRefresh = useCallback(() => {
    inflight.current?.abort()
    inflight.current = null
  }, [])

  useEffect(() => {
    void refresh()
    return cancelRefresh
  }, [refresh, cancelRefresh])

  const pending = summary?.status === 'pending_approval'
  useEffect(() => {
    if (!pending || typeof globalThis.EventSource !== 'function') return
    const events = new EventSource(invitationEventsPath(token))
    events.onopen = () => {
      setConnected(true)
      // 连接建立或重连时补读摘要，覆盖尚未订阅期间发生的审批。
      void refresh(true)
    }
    events.onerror = () => setConnected(false)
    const onStatus = (event: MessageEvent<string>) => {
      try {
        const status: unknown = JSON.parse(event.data)?.status
        if (status !== 'approved' && status !== 'rejected' && status !== 'expired' && status !== 'revoked') return
        cancelRefresh()
        setRefreshing(false)
        setLoadError(null)
        setSummary(current => current?.status === 'pending_approval' ? { ...current, status } : current)
        events.close()
      } catch {
        // 略过格式不对的事件，继续接收下一条。
      }
    }
    events.addEventListener('status', onStatus)
    return () => {
      events.removeEventListener('status', onStatus)
      events.onopen = null
      events.onerror = null
      events.close()
    }
  }, [pending, token, refresh, cancelRefresh])

  const submitted = (result: SubmittedInvitation) => {
    setSummary(current => current && {
      ...current,
      ...result,
      tenantName: result.tenantName ?? current.tenantName,
      organizationName: result.organizationName ?? current.organizationName,
      positionName: result.positionName ?? current.positionName,
    })
  }

  if (!getInvitation || !sendInvitationCode || !submitInvitationApplication || !summary) {
    const unavailable = !getInvitation || !sendInvitationCode || !submitInvitationApplication
    return (
      <section className="jx-invite jx-stack-sm" aria-labelledby="invite-heading">
        <ViewHeading id="invite-heading" focusOnMount={false}>{t('invite.title')}</ViewHeading>
        {unavailable ? <ErrorAlert message={t('invite.unavailable')} /> : loadError ? (
          <>
            <ErrorAlert message={describeError(loadError, t)} />
            <Button variant="outline" onClick={() => void refresh()}>{t('select.retry')}</Button>
          </>
        ) : <BusyLine message={t('invite.loading')} />}
      </section>
    )
  }

  const { status, tenantName, organizationName, positionName, application, lockedEmail } = summary
  const email = application?.email ?? lockedEmail
  const heading = status === 'ready' ? 'invite.heading' : status === 'pending_approval' ? 'invite.pending' : `invite.${status}` as const
  return (
    <section className="jx-invite jx-stack-md" aria-labelledby="invite-heading">
      <div className="jx-stack-sm">
        {status === 'ready' && <p className="jx-invite-hint">{t('invite.context')}</p>}
        {pending && application?.id && <p className="jx-invite-hint">{t('invite.reference', { id: application.id })}</p>}
        <ViewHeading id="invite-heading" key={status}>{t(heading)}</ViewHeading>
        {pending && <p className="jx-invite-hint">{email ? t('invite.pendingEmail', { email }) : t('invite.pendingHint')}</p>}
      </div>
      {status === 'ready' && (
        <>
          <dl className="jx-invite-summary">
            {tenantName && <><dt>{t('organization.tenant')}</dt><dd>{tenantName}</dd></>}
            {organizationName && <><dt>{t('invite.department')}</dt><dd>{organizationName}</dd></>}
            {positionName && <><dt>{t('invite.position')}</dt><dd>{positionName}</dd></>}
          </dl>
          <InviteForm
            lockedEmail={lockedEmail}
            sendCode={(address, signal) => sendInvitationCode(token, address, signal)}
            apply={(input, signal) => submitInvitationApplication(token, input, signal)}
            onSubmitted={submitted}
          />
        </>
      )}
      {pending && (
        <>
          <ol className="jx-invite-timeline">
            <li>
              <span className="jx-step-done" aria-hidden="true">✓</span>
              <div><strong>{t('invite.verified')}</strong>{email && <small>{[application?.displayName, email].filter(Boolean).join(' · ')}</small>}</div>
            </li>
            <li aria-current="step">
              <span className="jx-step-current" aria-hidden="true">●</span>
              <div><strong>{t('invite.awaiting')}</strong><small>{[tenantName, organizationName, positionName].filter(Boolean).join(' › ')}</small></div>
            </li>
            <li>
              <span className="jx-step-next" aria-hidden="true">3</span>
              <div><strong>{t('invite.next')}</strong></div>
            </li>
          </ol>
          <p role="status" className={`jx-approval-status${connected ? ' jx-approval-status-positive' : ''}`}>
            <span aria-hidden="true" />{t(connected ? 'invite.live' : 'invite.checkManually')}
          </p>
          {loadError !== null && <ErrorAlert message={describeError(loadError, t)} />}
          <Button variant="outline" disabled={refreshing} onClick={() => void refresh()}>{t(refreshing ? 'invite.refreshing' : 'invite.refresh')}</Button>
        </>
      )}
      {status === 'approved' && (
        <>
          <p className="jx-invite-hint">{t(loginUrl ? 'invite.approvedHint' : 'invite.openClient')}</p>
          <a className="jx-invite-login" href={loginUrl ?? LOGIN_PATH}>{t(loginUrl ? 'invite.signIn' : 'invite.signInHelp')}</a>
        </>
      )}
      {status === 'rejected' && <p className="jx-invite-hint">{t('invite.contactAdmin')}</p>}
      {(status === 'invalid' || status === 'expired' || status === 'revoked') && <p className="jx-invite-hint">{t('invite.askAgain')}</p>}
    </section>
  )
}
