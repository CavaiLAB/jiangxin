import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, CircleCheck, KeyRound } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AuthLayout,
  BusyLine,
  describeAuthError,
  ErrorAlert,
  I18nProvider,
  isAbort,
  isAuthApiError,
  readStoredLocale,
  useDocumentTitle,
  useI18n,
  useOptionalI18n,
  ViewHeading,
  type MessageKey,
} from '@jx/auth-login/shell'
import type {
  AuthSetupProfileDescriptor,
  AuthSetupStatus,
  AuthSetupSurfaceProps,
  AuthTranslate,
  BootstrapSetupConfig,
  JxAuthSetupProfilesService,
  SetupConnectionProbeInput,
  SetupDirectoriesInput,
} from '@jx/platform/contracts'
import { Field, FieldDescription, FieldGroup, FieldLabel, PasswordInput, Spinner } from '@jx/ui-kit'

export function FirstRunWizard(props: AuthSetupSurfaceProps & { readonly profilesService: JxAuthSetupProfilesService }) {
  const existing = useOptionalI18n()
  if (existing) return <FirstRunWizardInner {...props} />
  return (
    <I18nProvider initial={props.locale ?? readStoredLocale()}>
      <FirstRunWizardInner {...props} />
    </I18nProvider>
  )
}

function FirstRunWizardInner({
  profilesService,
  api,
  loginRedirectUrl = null,
  onNavigateLogin,
  onCompleted,
}: AuthSetupSurfaceProps & { readonly profilesService: JxAuthSetupProfilesService }) {
  const { t } = useI18n()
  const [registeredProfiles, setRegisteredProfiles] = useState(() => profilesService.list())
  useEffect(() => profilesService.subscribe(() => setRegisteredProfiles(profilesService.list())), [profilesService])

  const [status, setStatus] = useState<AuthSetupStatus | null>(null)
  const [completed, setCompleted] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [validationMessage, setValidationMessage] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [verifyingInfra, setVerifyingInfra] = useState(false)
  const [visible, setVisible] = useState(false)
  const [infraVerified, setInfraVerified] = useState(false)
  const [setupKeyValue, setSetupKeyValue] = useState('')
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null)
  const [configsByProfile, setConfigsByProfile] = useState<Record<string, BootstrapSetupConfig>>({})
  const setupKeyRef = useRef<HTMLInputElement | null>(null)
  const request = useRef<AbortController | null>(null)

  const state = completed ? 'complete' : (status?.state ?? null)
  const databaseConfigured = status?.databaseConfigured !== false

  const availableProfiles = useMemo<readonly AuthSetupProfileDescriptor[]>(() => {
    const serverAllowed = status?.profiles
    if (!serverAllowed || serverAllowed.length === 0) return registeredProfiles
    const filtered = registeredProfiles.filter(p => serverAllowed.includes(p.id))
    return filtered.length > 0 ? filtered : registeredProfiles
  }, [registeredProfiles, status?.profiles])

  const activeProfile = useMemo<AuthSetupProfileDescriptor | undefined>(() => {
    if (availableProfiles.length === 0) return undefined
    if (selectedProfileId) {
      const found = availableProfiles.find(p => p.id === selectedProfileId)
      if (found) return found
    }
    if (status?.defaultProfile) {
      const preferred = availableProfiles.find(p => p.id === status.defaultProfile)
      if (preferred) return preferred
    }
    return availableProfiles[0]
  }, [availableProfiles, selectedProfileId, status?.defaultProfile])

  const hasInfraStep = availableProfiles.length > 0
  const onInfraStep = hasInfraStep && !infraVerified

  useDocumentTitle(state === 'complete' ? 'setup.ready' : onInfraStep ? 'setup.infraTitle' : 'setup.title')

  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    void api.readStatus(controller.signal).then(
      next => {
        if (controller.signal.aborted) return
        if (next.state === 'complete') {
          if (loginRedirectUrl && onNavigateLogin) {
            onNavigateLogin(loginRedirectUrl)
            return
          }
          if (onCompleted) {
            onCompleted()
            return
          }
        }
        setStatus(next)
      },
      cause => {
        if (!controller.signal.aborted) setError(cause)
      },
    )
    return () => {
      controller.abort()
      request.current?.abort()
    }
  }, [api, attempt, loginRedirectUrl, onCompleted, onNavigateLogin])

  const translate = useCallback<AuthTranslate>(
    (key, values) => t(key as MessageKey, values),
    [t],
  )

  const activeConfig = useMemo<BootstrapSetupConfig | undefined>(() => {
    if (!activeProfile) return undefined
    const config = configsByProfile[activeProfile.id] ?? activeProfile.createInitialConfig()
    if (activeProfile.id !== 'standalone' || !config.site || config.site.dataDirectory || !status?.defaultDataDirectory) return config
    return { ...config, site: { ...config.site, dataDirectory: status.defaultDataDirectory } }
  }, [activeProfile, configsByProfile, status?.defaultDataDirectory])

  const handleConfigChange = useCallback((next: BootstrapSetupConfig) => {
    if (!activeProfile) return
    setValidationMessage(null)
    setInfraVerified(false)
    setConfigsByProfile(prev => ({ ...prev, [activeProfile.id]: next }))
  }, [activeProfile])

  const handleProbe = useMemo(() => {
    if (!api.probeConnection) return undefined
    return async (input: Omit<SetupConnectionProbeInput, 'setupKey'>) => {
      const currentKey = state === 'key' ? setupKeyValue.trim() : undefined
      return api.probeConnection!({
        ...input,
        ...(currentKey ? { setupKey: currentKey } : {}),
      })
    }
  }, [api, setupKeyValue, state])

  const handleBrowseDirectories = useMemo(() => {
    if (!api.browseDirectories) return undefined
    return async (input: Omit<SetupDirectoriesInput, 'setupKey'>, signal?: AbortSignal) => {
      const currentKey = state === 'key' ? setupKeyValue.trim() : undefined
      return api.browseDirectories!({
        ...input,
        ...(currentKey ? { setupKey: currentKey } : {}),
      }, signal)
    }
  }, [api, setupKeyValue, state])

  const verifyInfraAndContinue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (verifyingInfra || !activeProfile || !activeConfig || (state !== 'local' && state !== 'key')) return

    const validationError = activeProfile.validate(activeConfig, translate)
    if (validationError) {
      setValidationMessage(validationError)
      return
    }
    if (state === 'key' && !setupKeyValue.trim()) {
      setValidationMessage(t('setup.keyRequired'))
      setupKeyRef.current?.focus()
      return
    }

    setValidationMessage(null)
    setError(null)
    if (!handleProbe) {
      setInfraVerified(true)
      return
    }

    setVerifyingInfra(true)
    try {
      const pgResult = await handleProbe({ target: 'postgres', postgres: activeConfig.postgres })
      if (!pgResult.ok) {
        setValidationMessage(t('setup.probeFailed', { detail: pgResult.detail }))
        return
      }
      if (activeConfig.redis?.enabled) {
        const redisResult = await handleProbe({ target: 'redis', redis: activeConfig.redis })
        if (!redisResult.ok) {
          setValidationMessage(t('setup.probeFailed', { detail: redisResult.detail }))
          return
        }
      }
      setInfraVerified(true)
    } catch (cause) {
      if (!isAbort(cause)) setError(cause)
    } finally {
      setVerifyingInfra(false)
    }
  }

  const finishSetup = (form: HTMLFormElement) => {
    form.reset()
    if (onCompleted) {
      onCompleted()
    } else {
      setCompleted(true)
    }
  }

  const submitAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (request.current || (state !== 'local' && state !== 'key')) return
    const form = event.currentTarget
    const data = new FormData(form)
    const username = String(data.get('username') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const confirm = form.elements.namedItem('confirm') as HTMLInputElement
    if (confirm.value !== password) {
      confirm.setCustomValidity(t('password.mismatch'))
      confirm.reportValidity()
      return
    }

    const keyFromField = state === 'key' ? (String(data.get('setupKey') ?? '').trim() || setupKeyValue.trim()) : ''
    if (state === 'key' && !keyFromField) {
      setValidationMessage(t('setup.keyRequired'))
      return
    }

    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setVisible(false)
    setError(null)
    setValidationMessage(null)
    try {
      await api.initialize(
        {
          username,
          password,
          ...(state === 'key' ? { setupKey: keyFromField } : {}),
          ...(hasInfraStep && activeConfig ? { bootstrap: activeConfig } : {}),
        },
        controller.signal,
      )
      if (!controller.signal.aborted) {
        finishSetup(form)
      }
    } catch (cause) {
      if (controller.signal.aborted || isAbort(cause)) return
      if (isAuthApiError(cause) && cause.status === 409 && cause.code === 'CONFLICT') {
        finishSetup(form)
      } else {
        setError(cause)
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  const apiMessage = isAuthApiError(error) && error.code === 'IDENTIFIER_IN_USE' ? t('setup.taken')
    : isAuthApiError(error) && error.code === 'INVALID_CREDENTIALS' ? t('setup.resume')
    : isAuthApiError(error) && error.status === 403 ? t('setup.wrongKey')
    : error ? describeAuthError(error, t) : null
  const message = validationMessage ?? apiMessage
  const complete = state === 'complete'
  const ProfileView = activeProfile?.View

  const verifiedSummaryMeta = useMemo(() => {
    if (!activeProfile || !activeConfig) return ''
    const parts: string[] = [activeProfile.label(translate)]
    if (activeConfig.postgres) {
      parts.push(`PostgreSQL ${activeConfig.postgres.host}:${activeConfig.postgres.port}/${activeConfig.postgres.database}`)
    }
    if (activeConfig.redis?.enabled) {
      parts.push(`Redis ${activeConfig.redis.host}:${activeConfig.redis.port}`)
    } else {
      parts.push(t('setup.verifiedSummaryRedisOff'))
    }
    if (activeConfig.profile === 'standalone' && activeConfig.site?.dataDirectory) {
      parts.push(activeConfig.site.dataDirectory)
    }
    return parts.join(' · ')
  }, [activeConfig, activeProfile, t, translate])

  return (
    <AuthLayout width={onInfraStep ? 'wide' : 'form'}>
      <section className="jx-step jx-setup">
        <ol className="jx-setup-progress" aria-label={t('setup.progress')}>
          {hasInfraStep && (
            <li aria-current={!complete && onInfraStep ? 'step' : undefined}>
              <span>{complete || infraVerified ? <Check size={14} /> : '1'}</span>
              {t('setup.infraStep')}
            </li>
          )}
          <li aria-current={!complete && !onInfraStep ? 'step' : undefined}>
            <span>{complete ? <Check size={14} /> : (hasInfraStep ? '2' : '1')}</span>
            {t('setup.accountStep')}
          </li>
          <li aria-current={complete ? 'step' : undefined}>
            <span>{hasInfraStep ? '3' : '2'}</span>
            {t('setup.doneStep')}
          </li>
        </ol>

        {complete ? (
          <>
            <CircleCheck className="jx-setup-icon" aria-hidden="true" />
            <ViewHeading>{t('setup.ready')}</ViewHeading>
            <p>{t('setup.next')}</p>
            {loginRedirectUrl && onNavigateLogin ? (
              <Button variant="primary" className="jx-auth-submit" onClick={() => onNavigateLogin(loginRedirectUrl)}>
                {t('setup.open')}
              </Button>
            ) : (
              <p>{t('setup.fromConsole')}</p>
            )}
          </>
        ) : state === 'installer' ? (
          <>
            <KeyRound className="jx-setup-icon" aria-hidden="true" />
            <ViewHeading>{t('setup.installer')}</ViewHeading>
            <p>{t('setup.installerDetail')}</p>
            {message && <ErrorAlert message={message} />}
            <Button variant="outline" onClick={() => setAttempt(n => n + 1)}>{t('select.retry')}</Button>
          </>
        ) : (
          <>
            <ViewHeading>{onInfraStep ? t('setup.infraTitle') : t('setup.title')}</ViewHeading>
            <p>{onInfraStep ? t('setup.infraIntro') : t('setup.intro')}</p>
            {message && <ErrorAlert message={message} />}
            {!state ? (
              message ? (
                <Button variant="outline" onClick={() => setAttempt(n => n + 1)}>{t('select.retry')}</Button>
              ) : (
                <BusyLine message={t('setup.loading')} />
              )
            ) : onInfraStep && activeProfile && activeConfig && ProfileView ? (
              <form className="jx-form jx-setup-form" onSubmit={event => void verifyInfraAndContinue(event)} aria-busy={verifyingInfra}>
                <div className="jx-setup-infra-box">
                  {availableProfiles.length > 1 ? (
                    <div className="jx-setup-profile-picker">
                      <span className="jx-setup-section-label">{t('setup.profileLabel')}</span>
                      <div className="jx-setup-profile-tabs" role="radiogroup" aria-label={t('setup.profileLabel')}>
                        {availableProfiles.map(profile => {
                          const selected = profile.id === activeProfile.id
                          return (
                            <button
                              key={profile.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              disabled={verifyingInfra}
                              className={'jx-setup-profile-tab' + (selected ? ' is-active' : '')}
                              onClick={() => {
                                setValidationMessage(null)
                                setSelectedProfileId(profile.id)
                              }}
                            >
                              <span className="jx-setup-profile-tab-title">{profile.label(translate)}</span>
                              <span className="jx-setup-profile-tab-desc">{profile.summary(translate)}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="jx-setup-profile-banner">
                      <strong>{activeProfile.label(translate)}</strong>
                      <span>{activeProfile.summary(translate)}</span>
                    </div>
                  )}

                  <ProfileView
                    value={activeConfig}
                    onChange={handleConfigChange}
                    disabled={verifyingInfra}
                    databaseConfigured={databaseConfigured}
                    t={translate}
                    onProbe={handleProbe}
                    onBrowseDirectories={handleBrowseDirectories}
                  />

                  {state === 'key' && (
                    <div className="jx-setup-card">
                      <FieldGroup>
                        <Field>
                          <FieldLabel htmlFor="setup-key">{t('setup.key')}</FieldLabel>
                          <Input
                            ref={setupKeyRef}
                            id="setup-key"
                            name="setupKey"
                            type="password"
                            className="jx-auth-input"
                            autoComplete="off"
                            maxLength={256}
                            required
                            value={setupKeyValue}
                            disabled={verifyingInfra}
                            aria-describedby="setup-key-hint"
                            onChange={e => setSetupKeyValue(e.currentTarget.value)}
                          />
                          <FieldDescription id="setup-key-hint">{t('setup.keyHint')}</FieldDescription>
                        </Field>
                      </FieldGroup>
                    </div>
                  )}
                </div>

                <Button variant="primary" className="jx-auth-submit" type="submit" disabled={verifyingInfra}>
                  {verifyingInfra && <Spinner />}
                  {verifyingInfra ? t('setup.verifyingInfra') : t('setup.verifyAndNext')}
                </Button>
              </form>
            ) : (
              <form className="jx-form jx-setup-form" onSubmit={event => void submitAccount(event)} aria-busy={busy}>
                {hasInfraStep && (
                  <div className="jx-setup-verified-bar" data-testid="setup-infra-verified">
                    <div className="jx-setup-verified-info">
                      <span className="jx-setup-verified-title">
                        <CircleCheck size={15} aria-hidden="true" />
                        <span>{t('setup.verifiedSummaryTitle')}</span>
                      </span>
                      <span className="jx-setup-verified-meta">{verifiedSummaryMeta}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setValidationMessage(null)
                        setError(null)
                        setInfraVerified(false)
                      }}
                    >
                      {t('setup.backToInfra')}
                    </Button>
                  </div>
                )}

                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="setup-name">{t('registration.username')}</FieldLabel>
                    <Input
                      id="setup-name"
                      name="username"
                      className="jx-auth-input"
                      required
                      disabled={busy}
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      minLength={3}
                      maxLength={32}
                      pattern={'[a-zA-Z][a-zA-Z0-9_.\\-]{2,31}'}
                      title={t('registration.usernameHint')}
                      aria-describedby="setup-name-hint"
                    />
                    <FieldDescription id="setup-name-hint">{t('registration.usernameHint')}</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="setup-password">{t('registration.password')}</FieldLabel>
                    <PasswordInput
                      id="setup-password"
                      name="password"
                      className="jx-auth-input"
                      autoComplete="new-password"
                      required
                      disabled={busy}
                      visible={visible}
                      onVisibleChange={setVisible}
                      showLabel={t('password.show')}
                      capsLockLabel={t('login.capsLock')}
                      onChange={e => {
                        const confirm = e.currentTarget.form?.elements.namedItem('confirm') as HTMLInputElement | null
                        confirm?.setCustomValidity('')
                      }}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="setup-confirm">{t('setup.confirm')}</FieldLabel>
                    <Input
                      id="setup-confirm"
                      name="confirm"
                      type="password"
                      className="jx-auth-input"
                      autoComplete="new-password"
                      required
                      disabled={busy}
                      onInput={e => e.currentTarget.setCustomValidity('')}
                    />
                  </Field>
                  {state === 'key' && !hasInfraStep && (
                    <Field>
                      <FieldLabel htmlFor="setup-key">{t('setup.key')}</FieldLabel>
                      <Input
                        ref={setupKeyRef}
                        id="setup-key"
                        name="setupKey"
                        type="password"
                        className="jx-auth-input"
                        autoComplete="off"
                        maxLength={256}
                        required
                        value={setupKeyValue}
                        disabled={busy}
                        aria-describedby="setup-key-hint"
                        onChange={e => setSetupKeyValue(e.currentTarget.value)}
                      />
                      <FieldDescription id="setup-key-hint">{t('setup.keyHint')}</FieldDescription>
                    </Field>
                  )}
                </FieldGroup>

                <Button variant="primary" className="jx-auth-submit" type="submit" disabled={busy}>
                  {busy && <Spinner />}
                  {t('setup.create')}
                </Button>
              </form>
            )}
          </>
        )}
      </section>
    </AuthLayout>
  )
}
