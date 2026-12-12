import { useId, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { CircleAlert, CircleCheck, Database, Server } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  parsePostgresConnectionString,
  parseRedisConnectionString,
  type AuthSetupProfileDescriptor,
  type AuthSetupProfileViewProps,
  type AuthTranslate,
  type BootstrapSetupConfig,
  type SetupConnectionProbeResult,
  type SetupPostgresConfig,
  type SetupRedisConfig,
} from '@jx/platform/contracts'
import { Field, FieldDescription, FieldGroup, FieldLabel, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

export function createInitialClusterConfig(): BootstrapSetupConfig {
  return {
    profile: 'cluster',
    postgres: {
      host: '',
      port: 5432,
      database: 'jiangxin',
      username: 'jx_admin',
      password: '',
      sslMode: 'require',
    },
    redis: {
      enabled: true,
      host: '',
      port: 6379,
      password: '',
    },
  }
}

export function validateClusterConfig(config: BootstrapSetupConfig, t: AuthTranslate): string | null {
  const pg = config.postgres
  if (!pg || !pg.host.trim() || !pg.database.trim() || !pg.username.trim() || !Number.isInteger(pg.port) || pg.port < 1 || pg.port > 65535) {
    return t('setup.validation.pgRequired')
  }
  const redis = config.redis
  if (!redis || !redis.enabled || !redis.host.trim() || !Number.isInteger(redis.port) || redis.port < 1 || redis.port > 65535) {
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

export function ClusterSetupProfileView({
  value,
  onChange,
  disabled,
  t,
  onProbe,
}: AuthSetupProfileViewProps) {
  const id = useId()
  const base = createInitialClusterConfig()
  const pg: SetupPostgresConfig = value.postgres ?? base.postgres!
  const redis: SetupRedisConfig = value.redis ?? base.redis!

  const [pgConnText, setPgConnText] = useState('')
  const [pgConnHint, setPgConnHint] = useState<{ ok: boolean; text: string } | null>(null)
  const [redisConnText, setRedisConnText] = useState('')
  const [redisConnHint, setRedisConnHint] = useState<{ ok: boolean; text: string } | null>(null)

  const [probingTarget, setProbingTarget] = useState<'postgres' | 'redis' | null>(null)
  const [pgProbe, setPgProbe] = useState<SetupConnectionProbeResult | null>(null)
  const [redisProbe, setRedisProbe] = useState<SetupConnectionProbeResult | null>(null)

  const patchPg = (patch: Partial<SetupPostgresConfig>) => {
    setPgProbe(null)
    onChange({ ...value, profile: 'cluster', postgres: { ...pg, ...patch } })
  }

  const patchRedis = (patch: Partial<SetupRedisConfig>) => {
    setRedisProbe(null)
    onChange({ ...value, profile: 'cluster', redis: { ...redis, ...patch, enabled: true } })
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

  const runProbe = async (target: 'postgres' | 'redis') => {
    if (!onProbe || probingTarget) return
    setProbingTarget(target)
    try {
      const result = await onProbe(target === 'postgres' ? { target, postgres: pg } : { target, redis })
      if (target === 'postgres') setPgProbe(result)
      else setRedisProbe(result)
    } catch (err) {
      const failed: SetupConnectionProbeResult = {
        ok: false,
        target,
        latencyMs: 0,
        detail: err instanceof Error ? err.message : 'Error',
      }
      if (target === 'postgres') setPgProbe(failed)
      else setRedisProbe(failed)
    } finally {
      setProbingTarget(null)
    }
  }

  return (
    <div className="jx-setup-profile" data-testid="setup-profile-cluster">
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
              onClick={() => void runProbe('postgres')}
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
                placeholder="postgresql://user:password@pg-ha.kun-system.svc:5432/jiangxin?sslmode=require"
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
                placeholder="pg-ha.kun-system.svc"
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
                <option value="require">require</option>
                <option value="prefer">prefer</option>
                <option value="disable">disable</option>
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
          {onProbe && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || probingTarget !== null || !redis.host.trim()}
              onClick={() => void runProbe('redis')}
            >
              {probingTarget === 'redis' && <Spinner />}
              {probingTarget === 'redis' ? t('setup.probing') : t('setup.probeButton')}
            </Button>
          )}
        </div>
        <FieldGroup>
          <FieldDescription>{t('setup.redis.requiredHint')}</FieldDescription>
          <Field>
            <FieldLabel htmlFor={`${id}-redis-conn`}>{t('setup.connString.redisLabel')}</FieldLabel>
            <div className="jx-setup-inline-row">
              <Input
                id={`${id}-redis-conn`}
                className="jx-auth-input"
                value={redisConnText}
                placeholder="redis://:password@redis-ha.kun-system.svc:6379/0"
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
                placeholder="redis-ha.kun-system.svc"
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
        <ProbeResultNotice result={redisProbe} t={t} />
      </div>
    </div>
  )
}

export const clusterSetupProfileDescriptor: AuthSetupProfileDescriptor = {
  id: 'cluster',
  order: 20,
  kunPluginId: 'kun.identity.setup.cluster',
  label: t => t('setup.cluster.label'),
  summary: t => t('setup.cluster.summary'),
  createInitialConfig: createInitialClusterConfig,
  validate: validateClusterConfig,
  View: ClusterSetupProfileView,
}

export const authSetupClusterPlugin = {
  name: 'jx.auth-setup-cluster',
  kunPluginId: 'kun.identity.setup.cluster',
  inject: ['jx.auth.setupProfiles'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.setupProfiles'].register(clusterSetupProfileDescriptor), 'jx.auth-setup-cluster')
  },
}
