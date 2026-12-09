import { useEffect, useId, useRef, useState } from 'react'
import { CircleAlert, KeyRound } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthConnector } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

/**
 * 单点登录（连接器）：
 *
 * 租户代码在上，连接器目录先按全局列出；填了租户代码后停顿 300ms 按租户重列。
 * 发起跳转委托给认证流程内核的 api.beginConnector，由内核补齐 returnUrl、校验上游地址并执行顶层导航，
 * 渠道插件不直接接触 returnUrl 或 window.location。发起时带上取消信号，组件卸载（别的登录方式先完成、页面换了
 * 视图）就取消，内核不再跳到上游。
 */
export function SsoConnectors({
  t,
  inspectError,
  api,
  ssoDefaultDomain,
  ssoOpenSignal,
}: Pick<AuthChannelViewProps, 't' | 'inspectError' | 'api' | 'ssoDefaultDomain' | 'ssoOpenSignal'>) {
  const id = useId()
  const tenantRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [tenant, setTenant] = useState(() => ssoDefaultDomain ?? '')
  const [tenantMissing, setTenantMissing] = useState(false)
  const [connectors, setConnectors] = useState<AuthConnector[]>([])
  const [listedFor, setListedFor] = useState<string | null>(null)
  const [starting, setStarting] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const beginning = useRef<AbortController | null>(null)
  const code = tenant.trim()

  useEffect(() => () => beginning.current?.abort(), [])

  useEffect(() => {
    if (ssoDefaultDomain && !tenant) setTenant(ssoDefaultDomain)
  }, [ssoDefaultDomain, tenant])

  useEffect(() => {
    if (ssoOpenSignal && ssoOpenSignal > 0) {
      setOpen(true)
      window.setTimeout(() => tenantRef.current?.focus(), 0)
    }
  }, [ssoOpenSignal])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api.listConnectors(code || null, controller.signal).then(items => {
        if (controller.signal.aborted) return
        setConnectors(items)
        setListedFor(code)
      }, () => {
        // 目录读不到时只剩账号密码登录，不另外报错。
      })
    }, code ? 300 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [api, code, open])

  const begin = async (connector: AuthConnector) => {
    if (starting) return
    setFailed(false)
    if (!code) {
      setTenantMissing(true)
      tenantRef.current?.focus()
      return
    }
    const controller = new AbortController()
    beginning.current = controller
    setStarting(connector.id)
    try {
      await api.beginConnector({ connectorId: connector.id, tenant: code }, controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      if (!inspectError(error).isAbort) setFailed(true)
      setStarting(null)
    }
  }

  const panelId = `${id}-panel`
  const tenantId = `${id}-tenant`
  return (
    <div className="jx-sso">
      <Button
        variant="ghost"
        size="sm"
        className="jx-sso-toggle"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(value => !value)}
        data-testid="identity-sso"
        icon={<KeyRound size={16} aria-hidden="true" />}
      >
        {t('sso.button')}
      </Button>
      {open && (
        <section id={panelId} aria-label={t('sso.panel')} data-testid="identity-connectors" className="jx-sso-panel">
          {failed && (
            <Notice tone="danger" role="alert">
              <CircleAlert aria-hidden="true" />
              <NoticeDescription>{t('sso.failed')}</NoticeDescription>
            </Notice>
          )}
          <Field>
            <FieldLabel htmlFor={tenantId}>{t('sso.tenantCode')}</FieldLabel>
            <Input
              ref={tenantRef}
              id={tenantId}
              name="tenant"
              autoComplete="organization"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="jx-mono-input"
              value={tenant}
              aria-invalid={tenantMissing || undefined}
              aria-describedby={tenantMissing ? `${tenantId}-error` : `${tenantId}-hint`}
              onChange={event => {
                setTenant(event.currentTarget.value)
                if (event.currentTarget.value.trim()) setTenantMissing(false)
              }}
            />
            {tenantMissing
              ? <FieldError id={`${tenantId}-error`}>{t('sso.tenantRequired')}</FieldError>
              : <FieldDescription id={`${tenantId}-hint`}>{t('sso.tenantCodeHint')}</FieldDescription>}
          </Field>
          {connectors.length > 0 ? (
            <div className="jx-sso-list">
              {connectors.map(connector => (
                <Button
                  key={connector.id}
                  variant="outline"
                  className="jx-sso-item"
                  disabled={starting !== null}
                  onClick={() => void begin(connector)}
                >
                  {starting === connector.id && <Spinner />}
                  {connector.displayName}
                </Button>
              ))}
            </div>
          ) : (
            code !== '' && listedFor === code && <p role="status" className="jx-muted-copy jx-small-copy">{t('sso.none')}</p>
          )}
          <span role="status" className="jx-sr-only">{starting ? t('sso.redirecting') : ''}</span>
        </section>
      )}
    </div>
  )
}
