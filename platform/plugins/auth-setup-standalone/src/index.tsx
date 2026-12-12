import { useEffect, useId, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { ArrowUp, CircleAlert, CircleCheck, Database, Folder, FolderCog, FolderOpen, FolderPlus, Server } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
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
import { Field, FieldDescription, FieldGroup, FieldLabel, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

const FALLBACK_DIR_PRESETS = [
  { label: '/var/lib/kun/data', path: '/var/lib/kun/data' },
  { label: '/data/jiangxin', path: '/data/jiangxin' },
  { label: '/opt/jiangxin/data', path: '/opt/jiangxin/data' },
] as const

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
      dataDirectory: '/var/lib/kun/data',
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
  const titleId = useId()
  const newFolderId = useId()
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newFolderName, setNewFolderName] = useState('')
  const [listing, setListing] = useState<SetupDirectoriesResult>(() => ({
    current: initialPath || FALLBACK_DIR_PRESETS[0].path,
    parent: null,
    presets: FALLBACK_DIR_PRESETS,
    directories: [],
  }))

  const loadDirectory = async (targetPath?: string) => {
    if (!onBrowse) {
      if (targetPath) setListing(prev => ({ ...prev, current: targetPath }))
      return
    }
    setLoading(true)
    setError(null)
    try {
      const next = await onBrowse(targetPath ? { path: targetPath } : {})
      setListing(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadDirectory(initialPath || undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim()
    if (!trimmed) return
    if (!onBrowse) {
      const nextPath = `${listing.current.replace(/\/+$/, '')}/${trimmed}`
      setListing(prev => ({ ...prev, current: nextPath }))
      setNewFolderName('')
      return
    }
    setCreating(true)
    setError(null)
    try {
      const next = await onBrowse({ path: listing.current, createName: trimmed })
      setListing(next)
      setNewFolderName('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      className="jx-dir-modal-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="jx-dir-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="jx-dir-modal-head">
          <h3 id={titleId}>{t('setup.dirPicker.title')}</h3>
        </div>

        {listing.presets.length > 0 && (
          <div>
            <span className="jx-setup-section-label">{t('setup.dirPicker.presets')}</span>
            <div className="jx-dir-presets">
              {listing.presets.map(preset => (
                <button
                  key={preset.path}
                  type="button"
                  className={'jx-dir-preset-btn' + (listing.current === preset.path ? ' is-active' : '')}
                  disabled={loading || creating}
                  onClick={() => void loadDirectory(preset.path)}
                >
                  <FolderOpen size={13} aria-hidden="true" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="jx-dir-current-bar">
          <span className="jx-dir-current-path" data-testid="dir-picker-current">
            {listing.current}
          </span>
          {listing.parent && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || creating}
              onClick={() => void loadDirectory(listing.parent!)}
            >
              <ArrowUp size={14} aria-hidden="true" />
              {t('setup.dirPicker.up')}
            </Button>
          )}
        </div>

        {error && (
          <Notice tone="danger" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <NoticeDescription>{error}</NoticeDescription>
          </Notice>
        )}

        <div className="jx-dir-list" aria-busy={loading}>
          {loading ? (
            <div className="jx-dir-empty">
              <Spinner />
            </div>
          ) : listing.directories.length === 0 ? (
            <p className="jx-dir-empty">{t('setup.dirPicker.empty')}</p>
          ) : (
            listing.directories.map(entry => (
              <button
                key={entry.path}
                type="button"
                className="jx-dir-item"
                onClick={() => void loadDirectory(entry.path)}
              >
                <Folder size={15} aria-hidden="true" />
                <span>{entry.name}</span>
              </button>
            ))
          )}
        </div>

        <div className="jx-setup-inline-row">
          <Input
            id={newFolderId}
            className="jx-auth-input"
            value={newFolderName}
            placeholder={t('setup.dirPicker.newPlaceholder')}
            aria-label={t('setup.dirPicker.newPlaceholder')}
            disabled={loading || creating}
            onChange={e => setNewFolderName(e.currentTarget.value)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || creating || !newFolderName.trim()}
            onClick={() => void handleCreateFolder()}
          >
            {creating ? <Spinner /> : <FolderPlus size={14} aria-hidden="true" />}
            {creating ? t('setup.dirPicker.creating') : t('setup.dirPicker.create')}
          </Button>
        </div>

        <div className="jx-dir-modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('setup.dirPicker.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={loading || creating || !listing.current}
            onClick={() => {
              onSelect(listing.current)
              onClose()
            }}
          >
            {t('setup.dirPicker.confirm')}
          </Button>
        </div>
      </div>
    </div>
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
              <select
                id={`${id}-pg-ssl`}
                className="jx-setup-select"
                value={pg.sslMode}
                disabled={disabled}
                onChange={e => patchPg({ sslMode: e.currentTarget.value as SetupPostgresConfig['sslMode'] })}
              >
                <option value="disable">disable</option>
                <option value="prefer">prefer</option>
                <option value="require">require</option>
              </select>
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
            <FieldLabel htmlFor={`${id}-site-datadir`}>{t('setup.site.dataDir')}</FieldLabel>
            <div className="jx-setup-inline-row">
              <Input
                id={`${id}-site-datadir`}
                className="jx-auth-input jx-setup-readonly-path"
                value={site.dataDirectory ?? ''}
                readOnly
                disabled={disabled}
                onClick={() => {
                  if (!disabled) setPickerOpen(true)
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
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
          initialPath={site.dataDirectory ?? '/var/lib/kun/data'}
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
