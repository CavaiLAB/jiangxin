import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { ArrowUp, ChevronRight, CircleAlert, CircleCheck, Database, Folder, FolderCog, FolderOpen, FolderPlus, Server } from 'lucide-react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  parsePostgresConnectionString,
  parseRedisConnectionString,
  type AuthSetupProfileDescriptor,
  type AuthSetupProfileViewProps,
  type AuthTranslate,
  type BootstrapSetupConfig,
  type SetupConnectionProbeResult,
  type SetupDirectoriesResult,
  type SetupPostgresConfig,
  type SetupRedisConfig,
  type SetupSiteConfig,
} from '@jx/platform/contracts'
import { Field, FieldDescription, FieldGroup, FieldLabel, Notice, NoticeDescription, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner } from '@jx/ui-kit'

const sslModes = ['disable', 'prefer', 'require'] as const

export function createInitialStandaloneConfig(): BootstrapSetupConfig {
  return {
    profile: 'standalone',
    postgres: {
      host: '',
      port: 5432,
      database: 'jiangxin',
      username: 'jx_admin',
      password: '',
      sslMode: 'disable',
    },
    redis: {
      enabled: false,
      host: '',
      port: 6379,
      password: '',
    },
    site: {
      systemName: '匠心工业智能体平台',
      dataDirectory: '',
    },
  }
}

export function validateStandaloneConfig(config: BootstrapSetupConfig, t: AuthTranslate): string | null {
  const pg = config.postgres
  if (!pg || !pg.host.trim() || !pg.database.trim() || !pg.username.trim() || !Number.isInteger(pg.port) || pg.port < 1 || pg.port > 65535) {
    return t('setup.validation.pgRequired')
  }
  const redis = config.redis
  if (redis?.enabled && (!redis.host.trim() || !Number.isInteger(redis.port) || redis.port < 1 || redis.port > 65535)) {
    return t('setup.validation.redisRequired')
  }
  return null
}

function ProbeResultNotice({ result, t }: { result: SetupConnectionProbeResult | null; t: AuthTranslate }) {
  if (!result) return null
  return (
    <Notice tone={result.ok ? 'neutral' : 'danger'} role={result.ok ? 'status' : 'alert'}>
      {result.ok ? <CircleCheck size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
      <NoticeDescription>
        {result.ok
          ? t('setup.probeSuccess', { ms: result.latencyMs, detail: result.detail })
          : t('setup.probeFailed', { detail: result.detail })}
      </NoticeDescription>
    </Notice>
  )
}

function DirectoryPickerDialog({
  initialPath,
  onBrowse,
  onSelect,
  onClose,
  t,
}: {
  initialPath: string
  onBrowse?: AuthSetupProfileViewProps['onBrowseDirectories']
  onSelect: (selectedPath: string) => void
  onClose: () => void
  t: AuthTranslate
}) {
  const [listing, setListing] = useState<SetupDirectoriesResult>()
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const request = useRef<AbortController | null>(null)
  const folders = useRef<HTMLDivElement>(null)
  const opener = useRef(document.activeElement)
  const load = useCallback(async (path?: string, createName?: string) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setCreating(!!createName)
    setError(false)
    try {
      if (!onBrowse) throw new Error()
      const next = await onBrowse({ ...(path ? {path} : {}), ...(createName ? {createName} : {}) }, controller.signal)
      if (controller.signal.aborted) return
      setListing(next)
      setNewFolderName('')
      if (folders.current) folders.current.scrollTop = 0
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
        setCreating(false)
      }
    }
  }, [onBrowse])

  useEffect(() => {
    void load(initialPath || undefined)
    return () => request.current?.abort()
  }, [load, initialPath])

  useEffect(() => {
    const trigger = opener.current
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll: true})
    }
  }, [])

  const current = listing?.current ?? ''
  const crumbs = listing?.breadcrumbs?.length ? listing.breadcrumbs : current ? [{ name: current, path: current }] : []
  const canCreate = !loading && !!current && !!newFolderName.trim()
  const create = () => { if (canCreate) void load(current, newFolderName.trim()) }

  return (
    <Modal open className="jx-dir-dialog"
      title={t('setup.dirPicker.title')} closeLabel={t('setup.dirPicker.close')} onClose={onClose}
      footer={
        <div className="jx-dir-footer">
          <div className="jx-dir-selection">
            <span>{t('setup.dirPicker.selected')}</span>
            <bdi title={current} data-testid="dir-picker-current">{current}</bdi>
          </div>
          <Button type="button" variant="outline" onClick={onClose}>{t('setup.dirPicker.cancel')}</Button>
          <Button type="button" variant="primary" disabled={loading || !current || error}
            onClick={() => {
              onSelect(current)
              onClose()
            }}>{t('setup.dirPicker.confirm')}</Button>
        </div>
      }
    >
      <div className="jx-dir-browser">
        {!!listing?.presets.length && (
          <section className="jx-dir-places" aria-label={t('setup.dirPicker.presets')}>
            <strong>{t('setup.dirPicker.presets')}</strong>
            <div className="jx-dir-presets">
              {listing.presets.map(preset => (
                <button type="button" key={preset.path} title={preset.path} disabled={loading}
                  aria-pressed={current === preset.path} onClick={() => void load(preset.path)}>
                  <FolderOpen size={14} aria-hidden />
                  {preset.label}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="jx-dir-toolbar">
          <Button type="button" variant="outline" disabled={loading || !listing?.parent}
            onClick={() => { if (listing?.parent) void load(listing.parent) }}>
            <ArrowUp size={15} aria-hidden />
            {t('setup.dirPicker.up')}
          </Button>
          <nav className="jx-dir-crumbs" aria-label={t('setup.dirPicker.current')}>
            {crumbs.map((crumb, index) => (
              <span key={crumb.path}>
                {index > 0 && <ChevronRight size={14} aria-hidden />}
                <button type="button" title={crumb.path} disabled={loading}
                  aria-current={crumb.path === current ? 'location' : undefined}
                  onClick={() => void load(crumb.path)}>{crumb.name}</button>
              </span>
            ))}
          </nav>
        </div>
        {error && (
          <Notice tone="danger" role="alert">
            <CircleAlert size={16} aria-hidden />
            <NoticeDescription>{t('setup.dirPicker.unavailable')}</NoticeDescription>
          </Notice>
        )}
        <div className="jx-dir-list" ref={folders} aria-busy={loading} role="group" aria-label={t('setup.dirPicker.folders')}>
          {loading ? <div className="jx-dir-empty"><Spinner /></div> :
            !listing?.directories.length ? !error && (
              <div className="jx-dir-empty"><FolderOpen size={29} aria-hidden />{t('setup.dirPicker.empty')}</div>
            ) : listing.directories.map(entry => (
              <button key={entry.path} type="button" title={entry.path} onClick={() => void load(entry.path)}>
                <Folder size={18} strokeWidth={1.7} aria-hidden />
                <bdi>{entry.name}</bdi>
                <ChevronRight size={16} aria-hidden />
              </button>
            ))}
        </div>
        <div className="jx-dir-create">
          <Input value={newFolderName} maxLength={64}
            placeholder={t('setup.dirPicker.newPlaceholder')} aria-label={t('setup.dirPicker.newPlaceholder')}
            disabled={loading || !current} onChange={e => setNewFolderName(e.currentTarget.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                create()
              }
            }} />
          <Button type="button" variant="outline" disabled={!canCreate} onClick={create}>
            {creating ? <Spinner /> : <FolderPlus size={16} aria-hidden />}
            {creating ? t('setup.dirPicker.creating') : t('setup.dirPicker.create')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function StandaloneSetupProfileView({
  value,
  onChange,
  disabled,
  t,
  onProbe,
  onBrowseDirectories,
}: AuthSetupProfileViewProps) {
  const id = useId()
  const base = createInitialStandaloneConfig()
  const pg: SetupPostgresConfig = value.postgres ?? base.postgres!
  const redis: SetupRedisConfig = value.redis ?? base.redis!
  const site: SetupSiteConfig = value.site ?? base.site!

  const [pgConnText, setPgConnText] = useState('')
  const [pgConnHint, setPgConnHint] = useState<{ ok: boolean; text: string } | null>(null)
  const [redisConnText, setRedisConnText] = useState('')
  const [redisConnHint, setRedisConnHint] = useState<{ ok: boolean; text: string } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  const [probingTarget, setProbingTarget] = useState<'postgres' | 'redis' | null>(null)
  const [pgProbe, setPgProbe] = useState<SetupConnectionProbeResult | null>(null)
  const [redisProbe, setRedisProbe] = useState<SetupConnectionProbeResult | null>(null)

  const patchPg = (patch: Partial<SetupPostgresConfig>) => {
    setPgProbe(null)
    onChange({ ...value, profile: 'standalone', postgres: { ...pg, ...patch } })
  }

  const patchRedis = (patch: Partial<SetupRedisConfig>) => {
    setRedisProbe(null)
    onChange({ ...value, profile: 'standalone', redis: { ...redis, ...patch } })
  }

  const patchSite = (patch: Partial<SetupSiteConfig>) => {
    onChange({ ...value, profile: 'standalone', site: { ...site, ...patch } })
  }

  const applyPgConnString = (raw: string, reportInvalid: boolean) => {
    const parsed = parsePostgresConnectionString(raw)
    if (parsed) {
      patchPg(parsed)
      setPgConnHint({ ok: true, text: t('setup.connString.parsed') })
    } else if (reportInvalid && raw.trim()) {
      setPgConnHint({ ok: false, text: t('setup.connString.invalid') })
    } else {
      setPgConnHint(null)
    }
  }

  const applyRedisConnString = (raw: string, reportInvalid: boolean) => {
    const parsed = parseRedisConnectionString(raw)
    if (parsed) {
      patchRedis({ ...parsed, enabled: true })
      setRedisConnHint({ ok: true, text: t('setup.connString.parsed') })
    } else if (reportInvalid && raw.trim()) {
      setRedisConnHint({ ok: false, text: t('setup.connString.invalid') })
    } else {
      setRedisConnHint(null)
    }
  }

  const probePostgres = async () => {
    if (!onProbe || probingTarget) return
    setProbingTarget('postgres')
    try {
      setPgProbe(await onProbe({ target: 'postgres', postgres: pg }))
    } catch (err) {
      setPgProbe({ ok: false, target: 'postgres', latencyMs: 0, detail: err instanceof Error ? err.message : 'Error' })
    } finally {
      setProbingTarget(null)
    }
  }

  const probeRedis = async () => {
    if (!onProbe || probingTarget) return
    setProbingTarget('redis')
    try {
      setRedisProbe(await onProbe({ target: 'redis', redis }))
    } catch (err) {
      setRedisProbe({ ok: false, target: 'redis', latencyMs: 0, detail: err instanceof Error ? err.message : 'Error' })
    } finally {
      setProbingTarget(null)
    }
  }

  return (
    <div className="jx-setup-profile" data-testid="setup-profile-standalone">
      <div className="jx-setup-card">
        <div className="jx-setup-card-head">
          <div className="jx-setup-card-title">
            <Database size={16} aria-hidden="true" />
            <h2>{t('setup.pg.heading')}</h2>
          </div>
          {onProbe && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || probingTarget !== null || !pg.host.trim()}
              onClick={() => void probePostgres()}
            >
              {probingTarget === 'postgres' && <Spinner />}
              {probingTarget === 'postgres' ? t('setup.probing') : t('setup.probeButton')}
            </Button>
          )}
        </div>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`${id}-pg-conn`}>{t('setup.connString.pgLabel')}</FieldLabel>
            <div className="jx-setup-inline-row">
              <Input
                id={`${id}-pg-conn`}
                type="password"
                className="jx-auth-input"
                value={pgConnText}
                placeholder="postgresql://user:password@pg.internal:5432/jiangxin?sslmode=disable"
                autoComplete="off"
                disabled={disabled}
                onChange={e => {
                  const next = e.currentTarget.value
                  setPgConnText(next)
                  applyPgConnString(next, false)
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || !pgConnText.trim()}
                onClick={() => applyPgConnString(pgConnText, true)}
              >
                {t('setup.connString.parse')}
              </Button>
            </div>
            {pgConnHint && <FieldDescription>{pgConnHint.text}</FieldDescription>}
          </Field>

          <div className="jx-setup-grid">
            <Field>
              <FieldLabel htmlFor={`${id}-pg-host`}>{t('setup.pg.host')}</FieldLabel>
              <Input
                id={`${id}-pg-host`}
                className="jx-auth-input"
                value={pg.host}
                placeholder="pg.internal"
                required
                disabled={disabled}
                onChange={e => patchPg({ host: e.currentTarget.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-pg-port`}>{t('setup.pg.port')}</FieldLabel>
              <Input
                id={`${id}-pg-port`}
                className="jx-auth-input"
                type="number"
                min={1}
                max={65535}
                value={String(pg.port)}
                required
                disabled={disabled}
                onChange={e => patchPg({ port: Number(e.currentTarget.value) || 0 })}
              />
            </Field>
          </div>
          <div className="jx-setup-grid">
            <Field>
              <FieldLabel htmlFor={`${id}-pg-db`}>{t('setup.pg.database')}</FieldLabel>
              <Input
                id={`${id}-pg-db`}
                className="jx-auth-input"
                value={pg.database}
                required
                disabled={disabled}
                onChange={e => patchPg({ database: e.currentTarget.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-pg-ssl`}>{t('setup.pg.sslMode')}</FieldLabel>
              <Select items={sslModes.map(value => ({ value, label: value }))} value={pg.sslMode} disabled={disabled}
                onValueChange={sslMode => { if (sslMode) patchPg({ sslMode }) }}>
                <SelectTrigger id={`${id}-pg-ssl`} className="jx-setup-select"><SelectValue /></SelectTrigger>
                <SelectContent>{sslModes.map(mode => <SelectItem key={mode} value={mode}>{mode}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </div>
          <div className="jx-setup-grid">
            <Field>
              <FieldLabel htmlFor={`${id}-pg-user`}>{t('setup.pg.username')}</FieldLabel>
              <Input
                id={`${id}-pg-user`}
                className="jx-auth-input"
                value={pg.username}
                autoComplete="off"
                required
                disabled={disabled}
                onChange={e => patchPg({ username: e.currentTarget.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-pg-pass`}>{t('setup.pg.password')}</FieldLabel>
              <Input
                id={`${id}-pg-pass`}
                className="jx-auth-input"
                type="password"
                value={pg.password}
                autoComplete="new-password"
                disabled={disabled}
                onChange={e => patchPg({ password: e.currentTarget.value })}
              />
            </Field>
          </div>
        </FieldGroup>
        <ProbeResultNotice result={pgProbe} t={t} />
      </div>

      <div className="jx-setup-card">
        <div className="jx-setup-card-head">
          <div className="jx-setup-card-title">
            <Server size={16} aria-hidden="true" />
            <h2>{t('setup.redis.heading')}</h2>
          </div>
          {redis.enabled && onProbe && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || probingTarget !== null || !redis.host.trim()}
              onClick={() => void probeRedis()}
            >
              {probingTarget === 'redis' && <Spinner />}
              {probingTarget === 'redis' ? t('setup.probing') : t('setup.probeButton')}
            </Button>
          )}
        </div>
        <label className="jx-setup-check">
          <input
            type="checkbox"
            checked={redis.enabled}
            disabled={disabled}
            onChange={e => patchRedis({ enabled: e.currentTarget.checked })}
          />
          <span>{t('setup.redis.enable')}</span>
        </label>
        {redis.enabled && (
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-redis-conn`}>{t('setup.connString.redisLabel')}</FieldLabel>
              <div className="jx-setup-inline-row">
                <Input
                  id={`${id}-redis-conn`}
                  type="password"
                  className="jx-auth-input"
                  value={redisConnText}
                  placeholder="redis://:password@redis.internal:6379/0"
                  autoComplete="off"
                  disabled={disabled}
                  onChange={e => {
                    const next = e.currentTarget.value
                    setRedisConnText(next)
                    applyRedisConnString(next, false)
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || !redisConnText.trim()}
                  onClick={() => applyRedisConnString(redisConnText, true)}
                >
                  {t('setup.connString.parse')}
                </Button>
              </div>
              {redisConnHint && <FieldDescription>{redisConnHint.text}</FieldDescription>}
            </Field>

            <div className="jx-setup-grid">
              <Field>
                <FieldLabel htmlFor={`${id}-redis-host`}>{t('setup.redis.host')}</FieldLabel>
                <Input
                  id={`${id}-redis-host`}
                  className="jx-auth-input"
                  value={redis.host}
                  placeholder="redis.internal"
                  required
                  disabled={disabled}
                  onChange={e => patchRedis({ host: e.currentTarget.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-redis-port`}>{t('setup.redis.port')}</FieldLabel>
                <Input
                  id={`${id}-redis-port`}
                  className="jx-auth-input"
                  type="number"
                  min={1}
                  max={65535}
                  value={String(redis.port)}
                  required
                  disabled={disabled}
                  onChange={e => patchRedis({ port: Number(e.currentTarget.value) || 0 })}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={`${id}-redis-pass`}>{t('setup.redis.password')}</FieldLabel>
              <Input
                id={`${id}-redis-pass`}
                className="jx-auth-input"
                type="password"
                value={redis.password ?? ''}
                autoComplete="new-password"
                disabled={disabled}
                onChange={e => patchRedis({ password: e.currentTarget.value })}
              />
            </Field>
          </FieldGroup>
        )}
        {redis.enabled && <ProbeResultNotice result={redisProbe} t={t} />}
      </div>

      <div className="jx-setup-card">
        <div className="jx-setup-card-head">
          <div className="jx-setup-card-title">
            <FolderCog size={16} aria-hidden="true" />
            <h2>{t('setup.site.dataDir')}</h2>
          </div>
        </div>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`${id}-site-datadir`}>{t('setup.site.dataPath')}</FieldLabel>
            <div className="jx-setup-path-row">
              <Input
                id={`${id}-site-datadir`}
                className="jx-auth-input jx-setup-readonly-path"
                value={site.dataDirectory ?? ''}
                title={site.dataDirectory}
                placeholder={t('setup.dirPicker.open')}
                readOnly
                disabled={disabled}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); setPickerOpen(true) }
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={disabled || !onBrowseDirectories}
                aria-haspopup="dialog"
                onClick={() => setPickerOpen(true)}
              >
                <FolderOpen size={14} aria-hidden="true" />
                {t('setup.dirPicker.open')}
              </Button>
            </div>
            <FieldDescription>{t('setup.dirPicker.hint')}</FieldDescription>
          </Field>
        </FieldGroup>
      </div>

      {pickerOpen && (
        <DirectoryPickerDialog
          initialPath={site.dataDirectory ?? ''}
          onBrowse={onBrowseDirectories}
          onSelect={selectedPath => patchSite({ dataDirectory: selectedPath })}
          onClose={() => setPickerOpen(false)}
          t={t}
        />
      )}
    </div>
  )
}

export const standaloneSetupProfileDescriptor: AuthSetupProfileDescriptor = {
  id: 'standalone',
  order: 10,
  kunPluginId: 'kun.identity.setup.standalone',
  label: t => t('setup.standalone.label'),
  summary: t => t('setup.standalone.summary'),
  createInitialConfig: createInitialStandaloneConfig,
  validate: validateStandaloneConfig,
  View: StandaloneSetupProfileView,
}

export const authSetupStandalonePlugin = {
  name: 'jx.auth-setup-standalone',
  kunPluginId: 'kun.identity.setup.standalone',
  inject: ['jx.auth.setupProfiles'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.setupProfiles'].register(standaloneSetupProfileDescriptor), 'jx.auth-setup-standalone')
  },
}
