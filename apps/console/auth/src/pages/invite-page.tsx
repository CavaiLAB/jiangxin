import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import { InviteForm } from '../components/invite-form.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { IdentityApiError, invitationEventsPath, type InvitationSummary, type SubmittedInvitation } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { LOGIN_PATH, hasInvitationTokenParameter, loginPageUrl, parseAuthorizeEntry, parseInvitationCode, parseInvitationToken } from '../lib/entry.ts'
import { describeError, isAbort } from '../lib/errors.ts'

const EMPTY_INVITATION: InvitationSummary = { status: 'invalid', tenantName: null, organizationName: null, positionName: null, lockedEmail: null, application: null }

function formatInviteCodeInput(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)
  return cleaned.length > 4 ? `${cleaned.slice(0, 4)} ${cleaned.slice(4)}` : cleaned
}

export function InvitePage() {
  const { t } = useI18n()
  const { search, origin } = window.location
  const urlToken = parseInvitationToken(search)
  const hasTokenParam = hasInvitationTokenParameter(search)
  const initialCode = parseInvitationCode(search)
  const [resolvedToken, setResolvedToken] = useState<string | null>(null)
  const activeToken = urlToken ?? resolvedToken
  const entry = parseAuthorizeEntry(search, origin)
  useDocumentTitle('invite.title')
  return (
    <AuthLayout width="focused" compact="web">
      {activeToken ? (
        <InvitationFlow key={activeToken} token={activeToken} loginUrl={entry ? loginPageUrl(entry.returnUrl) : null} />
      ) : hasTokenParam ? (
        <section className="jx-invite jx-stack-sm" aria-labelledby="invite-heading">
          <ViewHeading id="invite-heading">{t('invite.invalid')}</ViewHeading>
          <p className="jx-invite-hint">{t('invite.askAgain')}</p>
        </section>
      ) : (
        <InviteCodeEntry initialCode={initialCode} onResolved={setResolvedToken} />
      )}
    </AuthLayout>
  )
}

function InviteCodeEntry({ initialCode, onResolved }: { initialCode: string | null; onResolved: (token: string) => void }) {
  const { t } = useI18n()
  const { resolveInvitationCode } = useApi()
  const [code, setCode] = useState(() => initialCode ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inflight = useRef<AbortController | null>(null)
  const autoResolved = useRef(false)

  const lookup = useCallback(async (raw: string) => {
    const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (!resolveInvitationCode || inflight.current || cleaned.length !== 8) return
    const controller = new AbortController()
    inflight.current = controller
    setBusy(true)
    setError(null)
    try {
      const result = await resolveInvitationCode(cleaned, controller.signal)
      if (!controller.signal.aborted) onResolved(result.token)
    } catch (err) {
      if (controller.signal.aborted || isAbort(err)) return
      if (err instanceof IdentityApiError && (err.status === 404 || err.status === 410)) {
        setError(t('invite.codeEntryInvalid'))
      } else {
        setError(describeError(err, t))
      }
    } finally {
      if (inflight.current === controller) {
        inflight.current = null
        setBusy(false)
      }
    }
  }, [onResolved, resolveInvitationCode, t])

  useEffect(() => {
    if (initialCode && !autoResolved.current) {
      autoResolved.current = true
      void lookup(initialCode)
    }
    return () => inflight.current?.abort()
  }, [initialCode, lookup])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void lookup(code)
  }

  const normalizedLen = code.replace(/[^A-Za-z0-9]/g, '').length

  return (
    <section className="jx-invite jx-stack-md" aria-labelledby="invite-heading">
      <div className="jx-stack-sm">
        <ViewHeading id="invite-heading">{t('invite.codeEntryHeading')}</ViewHeading>
        <p className="jx-invite-hint">{t('invite.codeEntryHint')}</p>
      </div>
      {!resolveInvitationCode ? (
        <ErrorAlert message={t('invite.unavailable')} />
      ) : (
        <form className="jx-invite-form" onSubmit={submit}>
          <div className="jx-invite-field">
            <input
              className="jx-invite-code-input"
              type="text"
              required
              maxLength={9}
              aria-label={t('invite.codeEntryLabel')}
              placeholder={t('invite.codeEntryPlaceholder')}
              value={code}
              readOnly={busy}
              onChange={event => {
                setCode(formatInviteCodeInput(event.currentTarget.value))
                setError(null)
              }}
            />
          </div>
          {error && <ErrorAlert message={error} />}
          <Button type="submit" variant="primary" className="jx-cc-primary" disabled={busy || normalizedLen !== 8}>
            {t(busy ? 'invite.codeEntryChecking' : 'invite.codeEntrySubmit')}
          </Button>
        </form>
      )}
    </section>
  )
}

function InvitationFlow({ token, loginUrl }: { token: string; loginUrl: string | null }) {
  const { t } = useI18n()
  const { getInvitation, sendInvitationCode, submitInvitationApplication } = useApi()
  const [summary, setSummary] = useState<InvitationSummary | null>(null)
  const [selectedDeptNames, setSelectedDeptNames] = useState<readonly string[]>([])
  const [loadError, setLoadError] = useState<unknown>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [connected, setConnected] = useState(false)
  const inflight = useRef<AbortController | null>(null)
  const trackedAppId = summary?.kind === 'link' ? summary.application?.id ?? null : null
  const trackedAppIdRef = useRef<string | null>(null)
  trackedAppIdRef.current = trackedAppId

  const refresh = useCallback(async (quiet = false) => {
    if (!getInvitation || inflight.current) return
    const controller = new AbortController()
    inflight.current = controller
    if (!quiet) {
      setRefreshing(true)
      setLoadError(null)
    }
    try {
      const appId = trackedAppIdRef.current
      const next = appId
        ? await getInvitation(token, controller.signal, appId)
        : await getInvitation(token, controller.signal)
      if (controller.signal.aborted) return
      setLoadError(null)
      setSummary(current => {
        if (!current || (current.status !== 'pending_approval' && current.status !== 'approved' && current.status !== 'rejected')) return next
        // 审批处理中或链接邀请已产生明确结论时，可复用链接的无参数摘要可能仍为 ready，保留当前提交结果与详情。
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
    const events = new EventSource(invitationEventsPath(token, trackedAppId))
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
  }, [pending, token, trackedAppId, refresh, cancelRefresh])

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

  const { status, tenantName, organizationId, organizationName, positionName, application, lockedEmail, selectableDepartments, requireApproval } = summary
  const email = application?.email ?? lockedEmail
  const heading = status === 'ready' ? 'invite.heading' : status === 'pending_approval' ? 'invite.pending' : `invite.${status}` as const
  const departmentSummary = selectedDeptNames.length > 0
    ? [organizationName, ...selectedDeptNames].filter(Boolean).join(' › ')
    : organizationName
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
            {departmentSummary && <><dt>{t('invite.department')}</dt><dd>{departmentSummary}</dd></>}
            {positionName && <><dt>{t('invite.position')}</dt><dd>{positionName}</dd></>}
          </dl>
          <InviteForm
            lockedEmail={lockedEmail}
            rootOrganizationId={organizationId ?? null}
            rootOrganizationName={organizationName}
            selectableDepartments={selectableDepartments}
            requireApproval={requireApproval ?? true}
            onDepartmentChange={setSelectedDeptNames}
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
