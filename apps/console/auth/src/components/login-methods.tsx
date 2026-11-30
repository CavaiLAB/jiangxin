import { useEffect, useState } from 'react'
import { ArrowLeft, Mail } from 'lucide-react'
import { Button, FieldSeparator, Tabs, TabsList, TabsTrigger, TabsContent } from '@jx/ui-kit/standalone'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import type { MessageKey } from '../i18n/messages.ts'
import { useApi } from '../lib/api-context.tsx'
import type { LoginMethods, SignInOutcome } from '../lib/api.ts'
import type { AuthorizeEntry } from '../lib/entry.ts'
import { describeError } from '../lib/errors.ts'
import { AuthLayout, ViewHeading } from './auth-layout.tsx'
import { ErrorAlert } from './feedback.tsx'
import { Connectors } from './connectors.tsx'
import { SignupLinks } from './signup-links.tsx'
import { PasswordForm, type Credentials, type SubmitResult } from './password-form.tsx'
import { CodeLogin } from './code-login.tsx'
import { WechatLogin } from './wechat-login.tsx'

type Method = 'account' | 'sms' | 'email' | 'wechat' | 'register'

function WechatMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="jx-wechat-mark">
      <path
        fill="currentColor"
        d="M9.6 3C4.7 3 1 6.2 1 10.1c0 2.2 1.2 4.2 3.3 5.6l-.8 2.7 3.2-1.7c.8.2 1.6.4 2.5.4-.5-.9-.8-1.9-.8-3 0-3.8 3.7-6.9 8.2-6.9.4 0 .9.1 1.3.1C16.7 4.8 13.5 3 9.6 3ZM23 14.1c0-3.1-2.9-5.5-6.6-5.5s-6.6 2.4-6.6 5.5 2.9 5.6 6.6 5.6c.7 0 1.4-.1 2.1-.3l2.6 1.4-.6-2.3c1.6-1.1 2.5-2.7 2.5-4.4Z"
      />
      <g fill="white">
        <circle cx="6.8" cy="8.4" r="1" />
        <circle cx="12.3" cy="8.4" r="1" />
        <circle cx="14.1" cy="12.9" r=".8" />
        <circle cx="18.7" cy="12.9" r=".8" />
      </g>
    </svg>
  )
}

function AccountTitle() {
  useDocumentTitle('login.heading')
  return null
}

function MethodUnavailable({
  heading,
  children,
  onBack,
}: {
  heading: MessageKey
  children: string
  onBack: () => void
}) {
  const { t } = useI18n()
  useDocumentTitle(heading)
  return (
    <section className="jx-step">
      <button type="button" className="jx-back" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        {t('select.back')}
      </button>
      <ViewHeading>{t(heading)}</ViewHeading>
      <p className="text-muted-foreground">{children}</p>
    </section>
  )
}

export function LoginMethodsForm({
  entry,
  onPassword,
  onAuthenticated,
  onChangeMethod,
  returned,
  notice,
}: {
  entry: AuthorizeEntry
  onPassword: (credentials: Credentials) => Promise<SubmitResult>
  onAuthenticated: (result: SignInOutcome) => void
  onChangeMethod: () => void
  returned: boolean
  notice: unknown
}) {
  const { t } = useI18n()
  const api = useApi()
  const [method, setMethod] = useState<Method>('account')
  const [methods, setMethods] = useState<LoginMethods | null>(null)
  const [discoveryFailed, setDiscoveryFailed] = useState(false)
  const [lookup, setLookup] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setDiscoveryFailed(false)
    void api.loginMethods(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setMethods(value)
      },
      () => {
        if (!controller.signal.aborted) setDiscoveryFailed(true)
      }
    )
    return () => controller.abort()
  }, [api, lookup])
  const change = (next: Method) => {
    onChangeMethod()
    setMethod(next)
  }
  const back = () => change('account')
  const unavailable = (heading: MessageKey, message: MessageKey) => (
    <MethodUnavailable heading={heading} onBack={back}>
      {t(discoveryFailed ? 'method.discoveryFailed' : message)}
    </MethodUnavailable>
  )
  const codeForm = (mode: 'email' | 'sms' | 'register') => (
    <CodeLogin key={mode} mode={mode} clientId={entry.clientId} onBack={back} onAuthenticated={onAuthenticated} />
  )
  if (method === 'register') return <AuthLayout width="focused">{codeForm('register')}</AuthLayout>
  if (method === 'wechat')
    return (
      <AuthLayout>
        {methods?.wechat ? (
          <WechatLogin clientId={entry.clientId} onBack={back} onAuthenticated={onAuthenticated} />
        ) : (
          unavailable('wechat.title', 'wechat.unavailable')
        )}
      </AuthLayout>
    )
  if (method === 'email')
    return (
      <AuthLayout>
        {methods?.email ? codeForm('email') : unavailable('code.emailTitle', 'code.emailUnavailable')}
      </AuthLayout>
    )
  return (
    <AuthLayout>
      <section aria-labelledby="login-heading" className="jx-landing">
        {(method === 'account' || !methods?.sms) && <AccountTitle />}
        <div className="jx-welcome">
          <ViewHeading id="login-heading" focusOnMount={returned}>
            {t('welcome.heading')}
          </ViewHeading>
          <p className="text-sm text-muted-foreground">{t('login.description')}</p>
        </div>
        <Tabs
          value={method}
          onValueChange={(value) => {
            if (value === 'account' || value === 'sms') change(value)
          }}
        >
          <TabsList aria-label={t('method.label')} className="jx-tabs">
            <TabsTrigger value="account">{t('method.account')}</TabsTrigger>
            <TabsTrigger value="sms">{t('method.phone')}</TabsTrigger>
          </TabsList>
          <TabsContent value="account">
            {notice ? <ErrorAlert message={describeError(notice, t)} testId="identity-login-error" /> : null}
            <PasswordForm onSubmit={onPassword} autoFocus={!returned} testId="identity-login-form" />
          </TabsContent>
          <TabsContent value="sms">
            {methods?.sms ? (
              codeForm('sms')
            ) : (
              <p className="text-muted-foreground">
                {t(discoveryFailed ? 'method.discoveryFailed' : !methods ? 'method.loading' : 'code.phoneUnavailable')}
              </p>
            )}
          </TabsContent>
        </Tabs>
        <Connectors entry={entry} />
        <FieldSeparator>{t('login.otherMethods')}</FieldSeparator>
        <div className="jx-social">
          <Button variant="outline" onClick={() => change('wechat')} disabled={!methods && !discoveryFailed}>
            <WechatMark />
            {t('method.wechat')}
          </Button>
          <Button variant="outline" onClick={() => change('email')} disabled={!methods && !discoveryFailed}>
            <Mail aria-hidden="true" className="text-link" />
            {t('method.email')}
          </Button>
        </div>
        {methods?.registration && (
          <p className="text-center text-sm text-muted-foreground">
            {t('registration.prompt')}{' '}
            <Button variant="link" onClick={() => change('register')}>
              {t('registration.open')}
            </Button>
          </p>
        )}
        {discoveryFailed && (
          <Button variant="link" onClick={() => setLookup((n) => n + 1)}>
            {t('method.reload')}
          </Button>
        )}
        <SignupLinks />
      </section>
    </AuthLayout>
  )
}
