import type {} from '@deepseek-ai/cordis'
import { RequestError } from '@jx/platform/contracts'

export { RequestError }

export type Provider = 'openai-compatible' | 'gpustack' | 'gpuworks'
export type ConnectionMode = 'public' | 'internal'
export type VaultCategory = 'model-provider' | 'mcp-connector' | 'env-config' | 'login-credential'
export type VaultEnvironment = 'production' | 'staging' | 'development' | 'shared'

export interface ApiKeyView { id: string; name: string; maskedKey: string }
export interface ApiKeyInput { id?: string; name: string; apiKey?: string }
export interface Binding { provider: Provider; baseUrl: string; credentialRef: string | null }
export interface CreditRates { input?: number | null; output?: number | null; cache?: number | null }
export interface CreditWindow { days: number[]; start: string; end: string }
export interface Credits {
  mode?: 'unified' | 'peak' | null; unified?: CreditRates | null; peak?: CreditRates | null
  offPeak?: CreditRates | null; windows?: CreditWindow[] | null
}
export interface Capabilities {
  input?: string[] | null; output?: string[] | null; contextTokens?: number | null; maxInputTokens?: number | null; maxOutputTokens?: number | null
  streaming?: boolean | null; toolCalling?: boolean | null; reasoning?: boolean | null; structuredOutput?: boolean | null; gui?: boolean | null; efforts?: string[] | null
  credits?: Credits | null; tpm?: number | null; fallback?: string | null; quotaGroup?: string | null
}
export interface DirectoryModel {
  id: string; name?: string; family?: string; modalities?: { input?: string[]; output?: string[] }
  limit?: { context?: number; input?: number; output?: number }; reasoning?: boolean; toolCalling?: boolean; structuredOutput?: boolean
  reasoningOptions?: { type: string; values?: string[] }[]; cost?: { input?: number; output?: number; cache_read?: number }
}
export interface Directory { source: string; fetchedAt: string | null; stale: boolean; baseUrl?: string | null; models: DirectoryModel[] }
export interface DirectoryProvider {
  id: string; name: string; baseUrl: string | null; documentation: string | null; modelCount: number
}
export interface ProviderCatalogOverview {
  source: string; fetchedAt: string | null; stale: boolean; providerCount: number; modelCount: number; providers: DirectoryProvider[]
}
export interface ProviderCatalogRefreshResult {
  source: string; fetchedAt: string | null; stale: boolean; refreshed: boolean; providerCount: number; modelCount: number
}
export interface Probe { remoteName: string; kind: string; at: string; elapsedMs: number; outcome: string; answer: string | null }
export interface DeploymentSource {
  deploymentId: number
  servedName: string
  health: 'healthy' | 'degraded' | 'unknown'
}
export interface Upstream extends Binding {
  catalogId?: string | null; probe?: Probe | null
  vaultItemId?: string | null
  vaultItemName?: string | null
  vaultEnvironment?: string | null
  vaultVersion?: number | null
  connectionMode?: ConnectionMode
  hasApiKey?: boolean
  apiKeys?: ApiKeyView[]
  managementBaseUrl?: string | null
  managementTokenMask?: string | null
  candidateModels?: string[]
  deploymentSources?: DeploymentSource[]
  id: string; label: string; revision: number; active: Binding | null; reviewed: boolean
  health: 'unknown' | 'healthy' | 'degraded' | 'unavailable'; checkedAt: string | null; discovered: string[]
}
export interface Model {
  name: string; label: string; upstreamId: string; remoteName: string; kind: 'chat' | 'embedding'
  capabilities?: Capabilities | null; capacity: number; allTenants: boolean; tenants: string[]; enabled: boolean; revision: number
}
export interface SaveToVaultInput {
  id?: string
  name?: string
  environment?: VaultEnvironment
  folderPath?: string
}
export type UpstreamInput = Pick<Upstream, 'id' | 'label' | 'provider' | 'baseUrl' | 'credentialRef' | 'revision' | 'catalogId' | 'candidateModels'> & {
  connectionMode?: ConnectionMode
  apiKeys?: ApiKeyInput[]
  vaultItemId?: string | null
  saveToVault?: SaveToVaultInput
  managementBaseUrl?: string
  managementToken?: string
}
export type ModelInput = Omit<Model, 'enabled'> & { enabled?: boolean }
export type UpstreamWrite = UpstreamInput & { configuredModels?: ModelInput[] }
export interface Catalog { upstreams: Upstream[]; models: Model[] }

export interface DiscoverPreviewInput {
  upstreamId?: string
  provider: Provider
  baseUrl: string
  connectionMode?: ConnectionMode
  apiKeys?: ApiKeyInput[]
  vaultItemId?: string | null
  credentialRef?: string | null
  managementBaseUrl?: string
  managementToken?: string
}
export interface DiscoverPreviewResult {
  models: string[]
  count: number
  fetchedAt: string
}

export interface VaultEntry {
  key: string
  value: string | null
  maskedValue: string
  isSecret: boolean
  comment?: string | null
}
export interface VaultEntryInput {
  key: string
  value?: string | null
  isSecret: boolean
  comment?: string | null
  keepExisting?: boolean
}
export interface VaultUpstreamRef {
  id: string
  label: string
  provider: Provider
  baseUrl: string
}
export interface VaultItem {
  id: string
  name: string
  category: VaultCategory
  environment: VaultEnvironment
  folderPath: string
  description: string
  targetUrl?: string | null
  providerPreset?: string | null
  tags: string[]
  referenceUri: string
  currentVersion: number
  revision: number
  createdAt: string
  updatedAt: string
  updatedBy: string
  lastRotatedAt?: string | null
  secretCount: number
  configCount: number
  entries: VaultEntry[]
  referencedBy: VaultUpstreamRef[]
}
export interface VaultOverview {
  items: VaultItem[]
  summary: {
    total: number
    byCategory: Record<string, number>
    byEnvironment: Record<string, number>
    linkedUpstreams: number
  }
}
export interface VaultItemInput {
  id: string
  name: string
  category: VaultCategory
  environment: VaultEnvironment
  entries: VaultEntryInput[]
  revision: number
  folderPath?: string
  description?: string
  targetUrl?: string | null
  providerPreset?: string | null
  tags?: string[]
  changeSummary?: string
}
export interface VaultUpstreamOption {
  id: string
  name: string
  category: VaultCategory
  environment: VaultEnvironment
  folderPath: string
  providerPreset?: string | null
  baseUrl?: string | null
  referenceUri: string
  currentVersion: number
  apiKeys: ApiKeyView[]
  managementBaseUrl?: string | null
  managementTokenMask?: string | null
}
export interface VaultVersionRecord {
  version: number
  summary: string
  changedKeys: string[]
  entryCount: number
  secretCount: number
  keys: { key: string; isSecret: boolean; maskedValue: string }[]
  createdAt: string
  createdBy: string
}
export interface VaultVersionHistory {
  itemId: string
  currentVersion: number
  revision: number
  versions: VaultVersionRecord[]
}
export interface VaultRevealResult {
  id: string
  version: number
  revealedAt: string
  values: Record<string, string>
}

export interface PlaygroundMessage { role: 'user' | 'assistant'; content: string }
export interface PlaygroundReply { choices: { message: { content: string | null; reasoning_content?: string | null } }[] }
export interface PlaygroundQuota {
  enabled: boolean; period: 'day' | 'week' | 'month'; resetAt: string
  items: { group: string; models: string[]; usedCredits: number; remainingCredits: number | null; low: boolean }[]
}

export interface ModelGatewayApi {
  playgroundModels?(signal?: AbortSignal): Promise<{ data: { id: string }[] }>
  playgroundQuota?(signal?: AbortSignal): Promise<PlaygroundQuota>
  playgroundChat?(model: string, messages: PlaygroundMessage[]): Promise<PlaygroundReply>
  catalog(signal?: AbortSignal): Promise<Catalog>
  directory(id: string, signal?: AbortSignal, refresh?: boolean): Promise<Directory>
  providerCatalog?(signal?: AbortSignal, refresh?: boolean): Promise<ProviderCatalogOverview>
  refreshProviderCatalog?(): Promise<ProviderCatalogRefreshResult>
  discoverPreview?(input: DiscoverPreviewInput): Promise<DiscoverPreviewResult>
  vaultItems?(signal?: AbortSignal): Promise<VaultOverview>
  vaultUpstreamOptions?(signal?: AbortSignal): Promise<VaultUpstreamOption[]>
  vaultVersions?(id: string, signal?: AbortSignal): Promise<VaultVersionHistory>
  saveVaultItem?(input: VaultItemInput, isUpdate?: boolean): Promise<void>
  rollbackVaultItem?(id: string, targetVersion: number, revision: number): Promise<void>
  revealVaultItem?(id: string, key?: string): Promise<VaultRevealResult>
  deleteVaultItem?(id: string, revision: number): Promise<void>
  probe(supplier: Upstream, remoteName: string, kind: Model['kind']): Promise<void>
  saveUpstream(input: UpstreamWrite): Promise<void>
  batchModels(body: { models: { name: string; revision: number }[]; modules: string[]; capabilities: Capabilities | null; allTenants?: boolean; tenants?: string[] }): Promise<void>
  saveModel(input: ModelInput): Promise<void>
  publish(model: Model): Promise<void>
  remove(resource: 'models' | 'upstreams', id: string, revision: number): Promise<void>
  discover(upstream: Upstream): Promise<void>
}

export function message(error: unknown) {
  if (!(error instanceof RequestError)) return '连接失败，请检查网络后重试。'
  if (error.status === 401) return '会话已过期，请重新登录。'
  if (error.status === 403) return '此账号没有对应的平台管理或明文查看权限。'
  if (error.pointer === '#/approval') return '此供应商的挂载凭据尚未在部署配置中生效。建议改用保险库凭据或在线填写 API Key 保存后立即生效。'
  if (error.pointer === '#/inUse') return '请先移除或解绑正在引用此记录的模型或供应商。'
  if (error.pointer === '#/enabled') return '请先将模型下线。'
  if (error.status === 409) return '记录已被修改或编号已存在，请刷新后核对。'
  if (error.pointer === '#/credentials') return '供应商拒绝了当前凭据（401/403），请核对 API Key 或保险库密钥。'
  if (error.pointer === '#/vaultItemId' || error.pointer === '#/vaultItem') return '请选择有效的保险库凭据，且不能与直填 API Key 或部署挂载引用同时使用。'
  if (error.pointer === '#/entries') return '请核对配置键名（以字母或下划线开头，不重复）且加密密钥值不能为空。'
  if (error.pointer === '#/targetVersion') return '请选择有效的历史版本进行回滚。'
  if (error.pointer === '#/folderPath') return '分组路径须以 / 开头，仅包含字母、数字、点、下划线或连字符。'
  if (error.pointer === '#/apiKeys') return '请核对 API Key 名称与密钥格式（最多 16 组），且不能与部署挂载凭据引用同时填写。'
  if (error.pointer === '#/managementBaseUrl') return '请填写有效的 GPUWorks 管理地址。'
  if (error.pointer === '#/managementToken') return '请填写 GPUWorks 平台令牌。更换管理地址时需要重新填写。'
  if (error.pointer === '#/connectionMode') return '请选择有效的连接方式。'
  if (error.pointer === '#/credentialRef') return '请填写平台模型凭据引用（secretRef://platform/models/...），带挂载引用的连接须使用 HTTPS。'
  if (error.pointer === '#/capabilities') return '请核对模态、思考档位、积分倍率（0–5000，最多 3 位小数）和 Token 上限。'
  if (error.pointer === '#/candidateModels') return '请核对候选模型 ID，每项最长 200 个字符，最多保存 4096 项。'
  if (error.pointer === '#/models') return '供应商已核对，但模型配置没有一次保存成功。请检查开放范围、模型 ID 和版本。'
  if (error.pointer === '#/modules') return '请选择要批量修改的模块。'
  if (error.pointer === '#/tenants') return '请填写一个或多个有效的租户 UUID。'
  if (error.status === 504) return '连接供应商超时，请检查接口地址与网络连通性。'
  if (error.status === 502) return '供应商接口未返回有效的模型列表，请核对 Base URL 是否正确（通常以 /v1 结尾）。'
  if (error.status === 400) return '请核对填写的编号、地址、密钥、容量和开放范围。'
  if (error.status === 404) return '模型组件未启用，或所选记录已移除。'
  return '模型服务暂时无法响应，请稍后重试。'
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.modelGatewayApi': ModelGatewayApi
  }
}
