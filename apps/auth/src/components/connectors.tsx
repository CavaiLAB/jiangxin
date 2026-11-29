import { useEffect, useId, useRef, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Button, Field, FieldDescription, FieldError, FieldLabel, Input, Spinner } from '@jx/ui-kit/standalone'
import type { Connector } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import type { AuthorizeEntry } from '../lib/entry.ts'
import { isAbort } from '../lib/errors.ts'
import { navigation } from '../lib/navigation.ts'
import { useI18n } from '../i18n/i18n.tsx'
import { ErrorAlert } from './feedback.tsx'

/**
 * 单点登录（连接器）：照 Kun 现有认证页的做法保留。
 *
 * 连接器登录的绑定键是「租户 × 连接器 × 上游身份」，发起前必须知道租户。所以点「单点登录」展开一块：租户代码在上，
 * 连接器目录先按全局列出；填了租户代码就按这个租户重列（停顿 300 毫秒再查）。没填租户代码就点连接器，只提示并把焦点
 * 移到租户代码，不发起。发起以后顶层跳到身份服务给的上游地址（校验过的 http 或 https 地址）。
 *
 * 入口有效就一直显示「单点登录」：全局目录为空时，挂了租户级连接器的企业也要能填代码查。
 */
export function Connectors({ entry }: { entry: AuthorizeEntry }) {
  const { t } = useI18n()
  const api = useApi()
  const id = useId()
  const tenantRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [tenant, setTenant] = useState('')
  const [tenantMissing, setTenantMissing] = useState(false)
  const [connectors, setConnectors] = useState<Connector[]>([])
  // 最近一次目录结果是按哪个租户代码查的：填了代码、这个代码的结果也回来了还是空的，才提示「没有可用的方式」。
  const [listedFor, setListedFor] = useState<string | null>(null)
  const [starting, setStarting] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const code = tenant.trim()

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

  const begin = async (connector: Connector) => {
    if (starting) return
    setFailed(false)
    if (!code) {
      setTenantMissing(true)
      tenantRef.current?.focus()
      return
    }
    setStarting(connector.id)
    try {
      const upstream = await api.beginConnector({ connectorId: connector.id, clientId: entry.clientId, tenant: code, returnUrl: entry.returnUrl })
      navigation.assign(upstream)
    } catch (error) {
      if (!isAbort(error)) setFailed(true)
      setStarting(null)
    }
  }

  const panelId = `${id}-panel`
  const tenantId = `${id}-tenant`
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="ghost"
        size="sm"
        className="self-end text-muted-foreground"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(value => !value)}
        data-testid="identity-sso"
      >
        <KeyRound aria-hidden="true" className="size-[18px]" />
        {t('sso.button')}
      </Button>
      {open && (
        <section id={panelId} aria-label={t('sso.panel')} data-testid="identity-connectors" className="flex flex-col gap-4 rounded-lg border border-border bg-muted p-4">
          {failed && <ErrorAlert message={t('sso.failed')} />}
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
              className="font-mono"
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
            <div className="flex flex-wrap gap-2">
              {connectors.map(connector => (
                <Button
                  key={connector.id}
                  variant="outline"
                  className="flex-[1_1_10rem]"
                  disabled={starting !== null}
                  focusableWhenDisabled
                  onClick={() => void begin(connector)}
                >
                  {starting === connector.id && <Spinner />}
                  {connector.displayName}
                </Button>
              ))}
            </div>
          ) : (
            code !== '' && listedFor === code && <p role="status" className="text-sm text-muted-foreground">{t('sso.none')}</p>
          )}
          <span role="status" className="sr-only">{starting ? t('sso.redirecting') : ''}</span>
        </section>
      )}
    </div>
  )
}
