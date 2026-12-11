import { useId, useState, type ComponentProps, type FormEvent } from 'react'
import { ArrowLeft, ChevronRight, ExternalLink, KeyRound, LockKeyhole, Plus, Search, Trash2 } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Field, FieldDescription, FieldError, FieldLabel, FormInput, PasswordInput, Select, SelectContent,
  SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit'
import { ProviderModelPicker } from './provider-model-picker.tsx'
import { ProviderEndpoint } from './provider-endpoint.tsx'
import { useProviderDirectory } from './use-provider-directory.ts'
import {
  BatchForm, CapabilityFields, CreditFields, TpmInput, baseModel, creditDraft, creditsValue, overlayModel, parseTpm,
} from './model-config.tsx'
import {
  message,
  type ApiKeyInput, type Capabilities, type ConnectionMode, type Model, type ModelGatewayApi,
  type ModelInput, type SaveToVaultInput, type Upstream, type UpstreamWrite, type VaultEnvironment,
  type VaultUpstreamOption,
} from './api.ts'
import { Brand, kindFor, logicalId, providers, referenceFor, type ModelRow, type Preset } from './providers.tsx'

interface Actions { busy: boolean; close(): void }
const idPattern = '[a-z0-9][a-z0-9._\\-]{0,95}'
const tenantId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function value(data: FormData, name: string) { return String(data.get(name) ?? '').trim() }

export function TextField({ label, hint, ...props }: ComponentProps<typeof FormInput> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <FormInput id={id} {...props} />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}

export function Choice({ label, current, choices, change, disabled }: {
  label: string; current: string; choices: { value: string; label: string }[]; change(value: string): void; disabled?: boolean
}) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={choices} value={current} disabled={disabled} onValueChange={v => { if (v != null) change(v) }}>
        <SelectTrigger id={id} className="jx:w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{choices.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  )
}

export function Footer({ busy, close, label }: Actions & { label: string }) {
  return (
    <div className="editor-footer">
      <Button variant="outline" type="button" onClick={close} disabled={busy}>取消</Button>
      <Button variant="primary" type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button>
    </div>
  )
}

interface DraftApiKey {
  rowKey: string
  id?: string
  name: string
  apiKey: string
  maskedKey?: string
}

type CredentialMode = 'apiKey' | 'vault' | 'secretRef'

interface ProviderDraft {
  label?: string
  id?: string
  url?: string
  credentialMode?: CredentialMode
  credential?: string
  vaultItemId?: string
  saveToVault?: boolean
  saveVaultId?: string
  saveVaultName?: string
  saveVaultEnv?: VaultEnvironment
  apiKeys?: DraftApiKey[]
  managementBaseUrl?: string
  managementToken?: string
  fallback?: string
  selected?: string[]
  sourceId?: string
  models?: Record<string, ModelInput>
}

const vaultEnvLabels: Record<VaultEnvironment, string> = {
  production: '生产 (production)',
  staging: '预发 (staging)',
  development: '开发 (development)',
  shared: '全局共享 (shared)',
}

function initialKeyRows(item?: Upstream): DraftApiKey[] {
  if (item?.apiKeys?.length && !item.vaultItemId) {
    return item.apiKeys.map((k, index) => ({
      rowKey: k.id || 'saved-' + index,
      id: k.id,
      name: k.name,
      apiKey: '',
      maskedKey: k.maskedKey,
    }))
  }
  return [{ rowKey: 'key-1', name: '默认密钥', apiKey: '' }]
}

function uniqueLogicalId(
  preferred: string,
  upstreamId: string,
  remote: string,
  existingModels: Model[],
  usedInBatch: Set<string>,
): string {
  const takenByOther = (candidate: string) =>
    usedInBatch.has(candidate) ||
    existingModels.some(m => m.name === candidate && !(m.upstreamId === upstreamId && m.remoteName === remote))

  if (!takenByOther(preferred)) return preferred
  const prefixed = `${upstreamId}-${preferred}`.slice(0, 96)
  if (!takenByOther(prefixed)) return prefixed
  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${prefixed.slice(0, 90)}-${suffix}`
    if (!takenByOther(candidate)) return candidate
  }
  return preferred
}

export function ProviderForm({
  item,
  preset,
  allProviders = providers,
  choose,
  readDirectory,
  refreshDirectory,
  discoverPreview,
  vaultOptions,
  initialVaultId,
  onOpenVault,
  connections = [],
  models = [],
  onTitle,
  busy,
  close,
  save,
}: Actions & {
  item?: Upstream
  connections?: Upstream[]
  models?: Model[]
  preset?: Preset
  allProviders?: readonly Preset[]
  choose(preset?: Preset): void
  onTitle?(title: string | null): void
  readDirectory: ModelGatewayApi['directory']
  refreshDirectory?: ModelGatewayApi['refreshProviderCatalog']
  discoverPreview?: ModelGatewayApi['discoverPreview']
  vaultOptions?: readonly VaultUpstreamOption[]
  initialVaultId?: string | null
  onOpenVault?(): void
  save(input: UpstreamWrite): void
}) {
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<string | null>(null)
  const [batchOpen, setBatchOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const [drafts, setDrafts] = useState<Record<string, ProviderDraft>>({})
  const [liveDiscovered, setLiveDiscovered] = useState<Record<string, string[]>>({})
  const [discovering, setDiscovering] = useState(false)
  const [discoverNotice, setDiscoverNotice] = useState('')
  const [discoverError, setDiscoverError] = useState('')

  const noPublicDirectory = !preset || preset.id === 'gpuworks' || preset.id === 'custom'
  const directory = useProviderDirectory(readDirectory, noPublicDirectory ? undefined : preset.id, refreshDirectory)
  const filtered = allProviders.filter(p => (p.label + p.id + p.group).toLowerCase().includes(query.trim().toLowerCase()))

  if (!preset) {
    return (
      <div className="supplier-picker">
        <div className="model-search">
          <FormInput
            type="search"
            leadingIcon={<Search size={15} />}
            aria-label="搜索供应商"
            placeholder="搜索名称，例如 DeepSeek、百炼"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <div className="supplier-options">
          {filtered.map(p => (
            <Button key={p.id} variant="outline" className="supplier-pick" onClick={() => choose(p)}>
              <Brand preset={p} />
              <span>
                {p.label}
                <small>{p.group}{p.modelCount ? ` · ${p.modelCount} 个模型` : ''}</small>
              </span>
              <ChevronRight size={15} />
            </Button>
          ))}
        </div>
        {!filtered.length && <p role="status">没有匹配的供应商。</p>}
      </div>
    )
  }

  const draft = drafts[preset.id] ?? {}
  const patch = (change: ProviderDraft) => setDrafts(previous => ({
    ...previous,
    [preset.id]: { ...previous[preset.id], ...change },
  }))

  const deployments = !item && preset.id === 'gpuworks' ? connections.filter(s => s.provider === 'gpuworks' && s.reviewed) : []
  const deployment = draft.sourceId !== undefined
    ? deployments.find(s => s.id === draft.sourceId)
    : deployments.length === 1 ? deployments[0] : undefined

  let suggestedId = preset.id
  for (let suffix = 2; connections.some(s => s.id === suggestedId); suffix++) suggestedId = preset.id + '-' + suffix

  const sortedVaultOptions = vaultOptions
    ? [...vaultOptions].sort((a, b) => Number(b.providerPreset === preset.id) - Number(a.providerPreset === preset.id))
    : undefined

  const defaultCredMode: CredentialMode = item?.vaultItemId || initialVaultId
    ? 'vault'
    : item?.credentialRef
      ? 'secretRef'
      : 'apiKey'
  const credentialMode = draft.credentialMode ?? defaultCredMode
  const selectedVaultId = draft.vaultItemId ?? item?.vaultItemId ?? initialVaultId ?? sortedVaultOptions?.[0]?.id ?? ''
  const selectedVault = sortedVaultOptions?.find(v => v.id === selectedVaultId)

  const isSelfHosted = preset.id === 'gpuworks'
  const isGpuWorks = item ? item.provider === 'gpuworks' : isSelfHosted
  const selected = draft.selected ?? item?.candidateModels ?? []
  const vaultBaseUrl = credentialMode === 'vault' ? selectedVault?.baseUrl ?? undefined : undefined
  const baseUrl = draft.url ?? item?.baseUrl ?? deployment?.baseUrl ?? vaultBaseUrl ?? preset.url
  const upstreamId = item?.id ?? draft.id ?? suggestedId
  const connectionMode: ConnectionMode = isSelfHosted ? 'internal' : 'public'
  const keyRows = draft.apiKeys ?? initialKeyRows(item)
  const managementBaseUrl = draft.managementBaseUrl ?? item?.managementBaseUrl ?? (credentialMode === 'vault' ? selectedVault?.managementBaseUrl ?? '' : '')
  const defaultFallback = draft.fallback ?? ''
  const hasVaultSupport = vaultOptions !== undefined

  const previewKey = `${preset.id}::${baseUrl}`
  const baseDiscovered = item?.baseUrl === baseUrl ? item.discovered : deployment?.baseUrl === baseUrl ? deployment.discovered : []
  const mergedDiscovered = [...new Set([...(liveDiscovered[previewKey] ?? []), ...(baseDiscovered ?? [])])]

  const supplier: Upstream = item ?? {
    id: upstreamId,
    label: draft.label ?? preset.label,
    provider: isSelfHosted ? 'gpuworks' : 'openai-compatible',
    baseUrl,
    credentialRef: credentialMode === 'secretRef' ? (draft.credential ?? null) : null,
    vaultItemId: credentialMode === 'vault' ? (selectedVaultId || null) : null,
    connectionMode,
    revision: 0,
    active: null,
    reviewed: credentialMode !== 'secretRef',
    health: 'unknown',
    checkedAt: null,
    discovered: mergedDiscovered,
  }

  const configurations: Record<string, Capabilities | null | undefined> = {}
  for (const model of models) if (model.upstreamId === item?.id) configurations[model.remoteName] = model.capabilities
  for (const [remote, model] of Object.entries(draft.models ?? {})) configurations[remote] = model.capabilities

  function registeredFor(remote: string) {
    return models.find(model => model.upstreamId === item?.id && model.remoteName === remote)
  }
  function openModel(remote: string) { setFocus(remote); setFormError(''); onTitle?.('配置模型 · ' + remote) }
  function leaveModel() { setFocus(null); setBatchOpen(false); onTitle?.(null) }

  if (focus) {
    const stored = draft.models?.[focus]
    const registered = registeredFor(focus)
    return (
      <ModelForm
        row={{
          remote: focus,
          reference: directory.data?.models.find(model => model.id === focus),
          registered: stored ? { ...stored, enabled: stored.enabled ?? registered?.enabled ?? true } : registered,
        }}
        supplier={supplier}
        availableModels={models}
        draftNote
        busy={busy}
        close={leaveModel}
        save={input => { patch({ models: { ...draft.models, [focus]: input } }); leaveModel() }}
      />
    )
  }

  if (batchOpen) {
    return (
      <BatchForm
        count={selected.length}
        allowAccess
        busy={busy}
        close={leaveModel}
        submit={change => {
          const next = { ...draft.models }
          for (const remote of selected) {
            const base = next[remote] ?? {
              ...baseModel(remote, preset.id, upstreamId, registeredFor(remote), directory.data?.models.find(model => model.id === remote), defaultFallback || undefined),
              ...(change.access ? {} : { allTenants: false, tenants: [] }),
            }
            next[remote] = overlayModel(base, change)
          }
          patch({ models: next })
          leaveModel()
        }}
      />
    )
  }

  function updateKeyRow(index: number, change: Partial<DraftApiKey>) {
    patch({
      apiKeys: keyRows.map((row, rowIndex) => rowIndex === index ? { ...row, ...change } : row),
    })
  }

  function addKeyRow() {
    if (keyRows.length >= 16) return
    patch({
      apiKeys: [
        ...keyRows,
        { rowKey: 'key-' + Date.now() + '-' + (keyRows.length + 1), name: `密钥 ${keyRows.length + 1}`, apiKey: '' },
      ],
    })
  }

  function removeKeyRow(index: number) {
    if (keyRows.length <= 1) {
      patch({ apiKeys: [{ rowKey: 'key-reset', name: '默认密钥', apiKey: '' }] })
      return
    }
    patch({ apiKeys: keyRows.filter((_, rowIndex) => rowIndex !== index) })
  }

  async function runDiscoverPreview() {
    if (!discoverPreview) return
    const trimmedUrl = baseUrl.trim()
    if (!trimmedUrl) {
      setDiscoverError('请先填写供应商 API 基础地址，再从接口获取模型。')
      setDiscoverNotice('')
      return
    }
    if (credentialMode === 'vault' && !selectedVaultId) {
      setDiscoverError('请先选择一个保险库凭据项目。')
      setDiscoverNotice('')
      return
    }
    setDiscovering(true)
    setDiscoverError('')
    setDiscoverNotice('')
    try {
      const apiKeysPayload = credentialMode === 'apiKey'
        ? keyRows
            .filter(k => Boolean(k.id) || k.apiKey.trim().length > 0)
            .map((k, idx) => ({
              ...(k.id ? { id: k.id } : {}),
              name: k.name.trim() || `密钥 ${idx + 1}`,
              ...(k.apiKey.trim() ? { apiKey: k.apiKey.trim() } : {}),
            }))
        : undefined
      const res = await discoverPreview({
        ...(item?.id ? { upstreamId: item.id } : {}),
        provider: item?.provider ?? (isSelfHosted ? 'gpuworks' : 'openai-compatible'),
        baseUrl: trimmedUrl,
        connectionMode,
        ...(apiKeysPayload?.length ? { apiKeys: apiKeysPayload } : {}),
        ...(credentialMode === 'vault' ? { vaultItemId: selectedVaultId } : {}),
        ...(credentialMode === 'secretRef' && draft.credential ? { credentialRef: draft.credential } : {}),
        ...(isGpuWorks && managementBaseUrl.trim() ? { managementBaseUrl: managementBaseUrl.trim() } : {}),
        ...(isGpuWorks && draft.managementToken?.trim() ? { managementToken: draft.managementToken.trim() } : {}),
      })
      setLiveDiscovered(prev => ({ ...prev, [previewKey]: res.models }))
      setDiscoverNotice(res.count > 0
        ? `已从供应商接口实时同步 ${res.count} 个最新可用模型（已标记「${isSelfHosted ? '部署已同步' : '账号可用'}」）。`
        : '接口已响应，但当前账号或节点暂未返回可用模型。')
    } catch (e) {
      setDiscoverError(message(e))
    } finally {
      setDiscovering(false)
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!preset) return
    const form = new FormData(e.currentTarget)
    const id = item?.id ?? value(form, 'id')
    const secretRefValue = credentialMode === 'secretRef' ? (value(form, 'ref') || null) : null
    if (credentialMode === 'vault' && !selectedVaultId) {
      setFormError('请选择一个保险库凭据项目，或切换为在线填写 API Key。')
      return
    }
    const canAutoEnable = !secretRefValue || Boolean(item?.reviewed && item.credentialRef === secretRefValue && item.baseUrl === value(form, 'url'))

    const explicitDrafts = selected.flatMap(remote => draft.models?.[remote] ? [draft.models[remote]!] : [])
    if (explicitDrafts.some(model => !model.allTenants && model.tenants.length === 0)) {
      setFormError('有模型已填写参数，但还没有开放范围。请打开配置补全，或在批量配置里选择开放范围。')
      return
    }

    const usedNames = new Set<string>()
    const configuredModels: ModelInput[] = []
    for (const remote of selected) {
      const explicit = draft.models?.[remote]
      const registered = registeredFor(remote)
      if (explicit) {
        if (usedNames.has(explicit.name)) {
          setFormError('工作区模型 ID 重复，请分别打开模型配置修改。')
          return
        }
        usedNames.add(explicit.name)
        configuredModels.push({
          ...explicit,
          upstreamId: id,
          enabled: canAutoEnable ? (explicit.enabled ?? registered?.enabled ?? true) : false,
        })
      } else {
        const auto = baseModel(
          remote,
          preset.id,
          id,
          registered,
          directory.data?.models.find(m => m.id === remote),
          defaultFallback || undefined,
        )
        const name = registered ? registered.name : uniqueLogicalId(auto.name, id, remote, models, usedNames)
        usedNames.add(name)
        configuredModels.push({
          ...auto,
          name,
          upstreamId: id,
          enabled: canAutoEnable ? (registered?.enabled ?? true) : false,
        })
      }
    }

    let apiKeysPayload: ApiKeyInput[] | undefined
    let saveToVaultPayload: SaveToVaultInput | undefined
    let vaultItemIdPayload: string | undefined

    if (credentialMode === 'apiKey') {
      const filled = keyRows.filter(k => Boolean(k.id) || k.apiKey.trim().length > 0)
      if (filled.length > 0 || Boolean(item?.apiKeys?.length && !item?.vaultItemId)) {
        apiKeysPayload = filled.map((k, idx) => ({
          ...(k.id ? { id: k.id } : {}),
          name: k.name.trim() || `密钥 ${idx + 1}`,
          ...(k.apiKey.trim() ? { apiKey: k.apiKey.trim() } : {}),
        }))
      }
      if (draft.saveToVault) {
        if (!keyRows.some(k => k.apiKey.trim().length > 0)) {
          setFormError('勾选「同时保存到保险库」时，请至少填写一组新的 API Key 明文。')
          return
        }
        saveToVaultPayload = {
          id: (draft.saveVaultId?.trim() || `${id}-vault`).slice(0, 96),
          name: (draft.saveVaultName?.trim() || `${value(form, 'label')} 凭据`).slice(0, 100),
          environment: draft.saveVaultEnv ?? 'production',
          folderPath: '/models',
        }
      } else if (item?.vaultItemId) {
        vaultItemIdPayload = ''
      }
    } else if (credentialMode === 'vault') {
      vaultItemIdPayload = selectedVaultId
    } else if (item?.vaultItemId) {
      vaultItemIdPayload = ''
    }

    setFormError('')
    const payload: UpstreamWrite = {
      id,
      label: value(form, 'label'),
      baseUrl: value(form, 'url'),
      credentialRef: secretRefValue,
      catalogId: preset.id,
      provider: item?.provider ?? (isSelfHosted ? 'gpuworks' : 'openai-compatible'),
      connectionMode,
      ...(apiKeysPayload !== undefined ? { apiKeys: apiKeysPayload } : {}),
      ...(vaultItemIdPayload !== undefined ? { vaultItemId: vaultItemIdPayload } : {}),
      ...(saveToVaultPayload !== undefined ? { saveToVault: saveToVaultPayload } : {}),
      ...(isGpuWorks && (draft.managementBaseUrl !== undefined || draft.managementToken?.trim())
        ? { managementBaseUrl: managementBaseUrl.trim(), ...(draft.managementToken?.trim() ? { managementToken: draft.managementToken.trim() } : {}) }
        : {}),
      revision: item?.revision ?? 0,
      candidateModels: selected,
    }
    save(configuredModels.length ? { ...payload, configuredModels } : payload)
  }

  const fallbackChoices = [
    { value: '', label: models.some(m => m.enabled && m.kind === 'chat') ? '不设置默认备用模型' : '在模型创建并开放后可配置备用模型' },
    ...models.filter(m => m.enabled && m.kind === 'chat').map(m => ({ value: m.name, label: `${m.label}（${m.name}）` })),
  ]

  return (
    <form className="editor-form" onSubmit={submit}>
      <fieldset className="editor-scroll" disabled={busy}>
        <section className="form-section">
          <div className="supplier-choice">
            <Brand preset={preset} size={32} />
            <strong>{preset.label}</strong>
            {!item && (
              <Button type="button" size="sm" variant="ghost" onClick={() => choose()}>
                <ArrowLeft size={14} />重新选择
              </Button>
            )}
          </div>
          {!item && (
            <Choice
              label="供应商"
              current={preset.id}
              choices={allProviders.map(p => ({ value: p.id, label: `${p.label} · ${p.group}` }))}
              change={nextId => {
                const target = allProviders.find(p => p.id === nextId)
                if (target) choose(target)
              }}
            />
          )}
          <div className="field-grid">
            <TextField
              label="供应商名称"
              name="label"
              required
              maxLength={100}
              value={draft.label ?? item?.label ?? preset.label}
              onChange={e => patch({ label: e.target.value })}
            />
            <TextField
              label="连接编号"
              name="id"
              required
              readOnly={!!item}
              pattern={idPattern}
              value={draft.id ?? item?.id ?? suggestedId}
              onChange={e => patch({ id: e.target.value })}
            />
          </div>
          {deployments.length > 1 && (
            <Choice
              label="已有部署"
              current={deployment?.id ?? ''}
              choices={[{ value: '', label: '手动填写' }, ...deployments.map(s => ({ value: s.id, label: s.label }))]}
              change={sourceId => patch({ sourceId, url: undefined, selected: [] })}
            />
          )}
          <ProviderEndpoint key={preset.id} preset={preset} value={baseUrl} change={url => patch({ url })} />

          <div className="api-keys-block">
            <div className="api-keys-header">
              <div className="multi-tag-label"><KeyRound size={14} aria-hidden="true" /> API Key</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {hasVaultSupport && credentialMode !== 'vault' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => patch({ credentialMode: 'vault' })}
                  >
                    <LockKeyhole size={13} />从保险库选择
                  </Button>
                )}
                {credentialMode !== 'apiKey' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => patch({ credentialMode: 'apiKey' })}
                  >
                    改用在线填写 API Key
                  </Button>
                )}
                {credentialMode !== 'secretRef' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => patch({ credentialMode: 'secretRef' })}
                  >
                    改用部署凭据引用
                  </Button>
                )}
              </div>
            </div>
            {credentialMode === 'apiKey' ? (
              <>
                <div className="api-key-rows">
                  {keyRows.map((row, index) => (
                    <div className="api-key-row" key={row.rowKey}>
                      <FormInput
                        aria-label={'密钥名称 ' + (index + 1)}
                        placeholder="名称"
                        maxLength={64}
                        value={row.name}
                        onChange={e => updateKeyRow(index, { name: e.target.value })}
                      />
                      <PasswordInput
                        aria-label={'API Key ' + (index + 1)}
                        placeholder={row.maskedKey ? `已保存 ${row.maskedKey}（留空保持不变）` : 'API KEY'}
                        autoComplete="off"
                        value={row.apiKey}
                        onChange={e => updateKeyRow(index, { apiKey: e.target.value })}
                        showLabel="显示密钥"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={'删除密钥 ' + (index + 1)}
                        onClick={() => removeKeyRow(index)}
                        icon={<Trash2 size={15} aria-hidden="true" />}
                      />
                    </div>
                  ))}
                </div>
                <div className="api-key-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={keyRows.length >= 16}
                    onClick={addKeyRow}
                    icon={<Plus size={14} />}
                  >
                    添加密钥
                  </Button>
                  <span className="muted-copy">
                    {isSelfHosted
                      ? '密钥加密存库且不回明文，保存即生效；配置多组密钥时支持自动轮询与故障切换。免密自托管节点可留空。'
                      : '密钥加密存库且不回明文，保存即生效；配置多组密钥时支持自动轮询与故障切换。'}
                  </span>
                </div>
                {hasVaultSupport && (
                  <>
                    <label className="vault-save-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.saveToVault)}
                        onChange={e => patch({
                          saveToVault: e.target.checked,
                          saveVaultId: draft.saveVaultId ?? `${upstreamId}-vault`,
                          saveVaultName: draft.saveVaultName ?? `${draft.label ?? item?.label ?? preset.label} 凭据`,
                        })}
                      />
                      <span>同时保存到保险库（集中加密托管、支持版本历史与跨服务复用）</span>
                    </label>
                    {draft.saveToVault && (
                      <div className="vault-save-inline">
                        <FormInput
                          aria-label="保险库项目名称"
                          placeholder="保险库项目名称"
                          maxLength={100}
                          value={draft.saveVaultName ?? `${draft.label ?? item?.label ?? preset.label} 凭据`}
                          onChange={e => patch({ saveVaultName: e.target.value })}
                        />
                        <FormInput
                          aria-label="保险库项目编号"
                          placeholder="项目编号（如 deepseek-prod）"
                          pattern={idPattern}
                          maxLength={96}
                          value={draft.saveVaultId ?? `${upstreamId}-vault`}
                          onChange={e => patch({ saveVaultId: e.target.value })}
                        />
                        <select
                          aria-label="保险库环境"
                          className="jx-native-select"
                          value={draft.saveVaultEnv ?? 'production'}
                          onChange={e => patch({ saveVaultEnv: e.target.value as VaultEnvironment })}
                        >
                          {(Object.entries(vaultEnvLabels) as [VaultEnvironment, string][]).map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </>
            ) : credentialMode === 'vault' ? (
              <div className="vault-bind-box">
                {sortedVaultOptions && sortedVaultOptions.length > 0 ? (
                  <>
                    <Choice
                      label="保险库凭据项目"
                      current={selectedVaultId}
                      choices={sortedVaultOptions.map(v => ({
                        value: v.id,
                        label: `${v.name} · ${vaultEnvLabels[v.environment] ?? v.environment}（v${v.currentVersion}，${v.apiKeys.length} 组密钥）`,
                      }))}
                      change={nextVaultId => {
                        const chosen = sortedVaultOptions.find(v => v.id === nextVaultId)
                        patch({
                          vaultItemId: nextVaultId,
                          ...(chosen?.baseUrl && draft.url === undefined ? { url: chosen.baseUrl } : {}),
                        })
                      }}
                    />
                    {selectedVault && (
                      <div className="vault-bind-meta">
                        <code>{selectedVault.referenceUri}</code>
                        {selectedVault.apiKeys.length > 0 ? (
                          <span>密钥池：{selectedVault.apiKeys.map(k => `${k.name}(${k.maskedKey})`).join('、')}</span>
                        ) : (
                          <span>此保险库项目尚未包含 API_KEY 密钥条目</span>
                        )}
                        {onOpenVault && (
                          <Button type="button" size="sm" variant="ghost" onClick={onOpenVault}>
                            <ExternalLink size={13} />前往保险库管理
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="vault-bind-meta">
                    <span>保险库中暂无可用凭据项目。你可切换为「在线填写 API Key」并勾选「同时保存到保险库」，或先前往保险库新建。</span>
                    {onOpenVault && (
                      <Button type="button" size="sm" variant="outline" onClick={onOpenVault}>
                        <ExternalLink size={13} />打开保险库
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <TextField
                label="凭据引用"
                name="ref"
                value={draft.credential ?? item?.credentialRef ?? ''}
                onChange={e => patch({ credential: e.target.value })}
                pattern="secretRef://platform/models/.+"
                placeholder={'secretRef://platform/models/' + preset.id}
                hint="填写部署环境中已挂载并批准的模型凭据引用。无需认证的本机服务可以留空。"
              />
            )}
          </div>
          {isGpuWorks && <div className="api-keys-block">
            <TextField label="GPUWorks 管理地址" name="managementBaseUrl" type="url"
              value={managementBaseUrl} onChange={event => patch({ managementBaseUrl: event.target.value })}
              placeholder="http://gpuworks.example.test:18800" />
            <label className="form-field">
              <span>GPUWorks 平台令牌</span>
              <PasswordInput
                aria-label="GPUWorks 平台令牌"
                autoComplete="off"
                placeholder={
                  (item?.managementTokenMask ?? (credentialMode === 'vault' ? selectedVault?.managementTokenMask : undefined))
                    ? `已保存 ${item?.managementTokenMask ?? selectedVault?.managementTokenMask}（留空保留）`
                    : 'gwp_…'
                }
                value={draft.managementToken ?? ''}
                onChange={event => patch({ managementToken: event.target.value })}
                showLabel="显示令牌"
              />
            </label>
          </div>}
        </section>

        <ProviderModelPicker
          key={preset.id}
          preset={preset}
          directory={directory.data}
          loading={directory.loading}
          refreshingDirectory={directory.refreshing}
          error={directory.error}
          retry={directory.retry}
          onRefreshDirectory={directory.forceRefresh}
          selected={selected}
          configurations={configurations}
          onConfigure={openModel}
          onBatch={() => { if (selected.length) { setBatchOpen(true); onTitle?.('批量配置') } }}
          discovered={mergedDiscovered}
          discoveringUpstream={discovering}
          discoverNotice={discoverNotice}
          discoverError={discoverError}
          onDiscoverUpstream={discoverPreview ? () => void runDiscoverPreview() : undefined}
          onChange={next => patch({ selected: next })}
        />

        <section className="form-section">
          <Choice
            label="备用模型"
            current={defaultFallback}
            disabled={fallbackChoices.length <= 1}
            choices={fallbackChoices}
            change={fallback => patch({ fallback })}
          />
        </section>

        {formError && <FieldError role="alert">{formError}</FieldError>}
      </fieldset>
      <Footer busy={busy} close={close} label="保存供应商" />
    </form>
  )
}

export function ModelForm({
  row,
  supplier,
  availableModels = [],
  busy,
  close,
  save,
  draftNote = false,
}: Actions & {
  row: ModelRow
  supplier: Upstream
  availableModels?: Model[]
  draftNote?: boolean
  save(input: ModelInput): void
}) {
  const item = row.registered
  const ref = row.reference ? referenceFor(row.reference) : undefined
  const [caps, setCaps] = useState<Capabilities>(() => {
    const base = item ? { ...item.capabilities } : ref ? { ...ref } : {}
    if (!item && row.reference && kindFor(row) === 'chat' && base.streaming == null) base.streaming = true
    return {
      ...base,
      contextTokens: item?.capabilities?.contextTokens ?? (item?.kind === 'chat' ? item.capacity : item ? null : ref?.contextTokens),
    }
  })
  const [credits, setCredits] = useState(() => creditDraft(item?.capabilities?.credits))
  const [tpm, setTpm] = useState(item?.capabilities?.tpm == null ? '' : String(item.capabilities.tpm))
  const [fallback, setFallback] = useState(item?.capabilities?.fallback ?? '')
  const [kind, setKind] = useState<Model['kind']>(kindFor(row))
  const [scope, setScope] = useState(item ? (item.allTenants ? 'all' : 'selected') : 'all')
  const [validation, setValidation] = useState('')
  const [dimension, setDimension] = useState(item?.kind === 'embedding' ? String(item.capacity) : '1024')
  const logical = logicalId(row.remote, supplier.id)
  const textScope = useId()
  const fallbackListId = useId()

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget), all = scope === 'all'
    const tenants = all ? [] : Array.from(new Set(value(form, 'tenants').split(/[\s,，]+/).filter(Boolean)))
    const priced = creditsValue(credits)
    const limit = parseTpm(tpm)
    const spare = fallback.trim()
    if (!all && (!tenants.length || tenants.some(t => !tenantId.test(t)))) {
      setValidation('请填写有效的租户 UUID，多个租户用逗号或换行分隔。')
      return
    }
    if (caps.contextTokens && [caps.maxInputTokens, caps.maxOutputTokens].some(n => n && n > caps.contextTokens!)) {
      setValidation('最大输入和输出 Token 均不能超过上下文窗口。')
      return
    }
    if (caps.efforts?.length === 1 && caps.efforts[0] === 'none') {
      setValidation('思考档位不能只选择 none。')
      return
    }
    if (priced === 'invalid') {
      setValidation('积分倍率需为 0 到 5000，最多三位小数；峰时时段需有星期且开始早于结束。')
      return
    }
    if (limit === undefined) {
      setValidation('TPM 需大于 0，或留空表示不限制。单位是百万 Token / 分钟。')
      return
    }
    if (spare && !/^[a-z0-9][a-z0-9._-]{0,95}$/.test(spare)) {
      setValidation('备用模型请填写工作区模型 ID。')
      return
    }
    const name = item?.name ?? value(form, 'name')
    if (spare === name) {
      setValidation('备用模型不能是当前模型。')
      return
    }
    setValidation('')
    save({
      name,
      label: value(form, 'label'),
      remoteName: row.remote,
      upstreamId: supplier.id,
      revision: item?.revision ?? 0,
      allTenants: all,
      tenants,
      kind,
      capacity: kind === 'embedding' ? Number(dimension) : Number(caps.contextTokens),
      enabled: item ? item.enabled : supplier.reviewed,
      capabilities: { ...caps, credits: priced, tpm: limit, fallback: spare || null, quotaGroup: value(form, 'quotaGroup') || null },
    })
  }

  const candidateFallbacks = availableModels.filter(m => m.enabled && m.kind === kind && m.name !== (item?.name ?? logical))

  return (
    <form className="editor-form" onSubmit={submit}>
      <fieldset className="editor-scroll" disabled={busy}>
        <CapabilityFields
          caps={caps}
          set={setCaps}
          reference={ref}
          requireContext={kind === 'chat'}
          adopt={ref ? () => setCaps(current => ({
            ...current,
            ...Object.fromEntries(Object.entries(ref).filter(([, entry]) => entry != null)),
          })) : undefined}
        />
        <CreditFields draft={credits} set={setCredits} cost={row.reference?.cost} />
        <section className="form-section">
          <label>积分模型组<input name="quotaGroup" defaultValue={item?.capabilities?.quotaGroup ?? ''}
            maxLength={96} pattern="[a-z0-9][a-z0-9._-]{0,95}" placeholder="默认使用模型 ID" /></label>
        </section>
        <section className="form-section">
          <h3>每分钟 Token 上限 (TPM)</h3>
          <TpmInput value={tpm} change={setTpm} />
        </section>
        <section className="form-section">
          <h3>模型标识与开放范围</h3>
          <div className="field-grid">
            <TextField label="显示名称" name="label" required maxLength={100} defaultValue={item?.label ?? row.reference?.name ?? row.remote} />
            <TextField label="工作区模型 ID" name="name" required readOnly={!!item} pattern={idPattern} defaultValue={item?.name ?? logical} />
            <Choice
              label="用途"
              current={kind}
              disabled={item?.enabled}
              choices={[{ value: 'chat', label: '对话' }, { value: 'embedding', label: '嵌入' }]}
              change={v => setKind(v as Model['kind'])}
            />
            <Choice
              label="开放范围"
              current={scope}
              choices={[{ value: 'all', label: '全部租户' }, { value: 'selected', label: '指定租户' }]}
              change={setScope}
            />
          </div>
          {scope === 'selected' && (
            <Field>
              <FieldLabel htmlFor={textScope}>租户 UUID</FieldLabel>
              <Textarea id={textScope} name="tenants" required rows={2} defaultValue={item?.tenants.join(', ')} placeholder="多个租户用逗号或换行分隔" />
            </Field>
          )}
          {kind === 'embedding' && (
            <TextField label="嵌入维度" type="number" min={1} max={100000000} required value={dimension} onChange={e => setDimension(e.target.value)} />
          )}
          <TextField
            label="备用模型"
            name="fallback"
            list={candidateFallbacks.length ? fallbackListId : undefined}
            value={fallback}
            onChange={e => setFallback(e.target.value)}
            placeholder="工作区模型 ID，可留空"
            hint="当前模型上游故障时改用的已开放模型（额度耗尽时不自动切换）。"
          />
          {candidateFallbacks.length > 0 && (
            <datalist id={fallbackListId}>
              {candidateFallbacks.map(m => <option key={m.name} value={m.name}>{m.label}</option>)}
            </datalist>
          )}
          {draftNote && <p className="muted-copy">当前修改先保存在供应商草稿里，点「保存供应商」时一并写入并生效。</p>}
        </section>
        {validation && <FieldError role="alert">{validation}</FieldError>}
      </fieldset>
      <Footer busy={busy} close={close} label="保存模型配置" />
    </form>
  )
}
