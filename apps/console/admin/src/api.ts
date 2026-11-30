import type { Connection, DeliveryTemplate, Integrations, Scene } from './integration-types'

export interface Session { subject: string; displayName?: string | null; tenantId?: string | null }
export type Provider = 'openai-compatible' | 'gpustack'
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
  credits?: Credits | null; tpm?: number | null; fallback?: string | null
}
export interface DirectoryModel {
  id: string; name?: string; family?: string; modalities?: { input?: string[]; output?: string[] }
  limit?: { context?: number; input?: number; output?: number }; reasoning?: boolean; toolCalling?: boolean; structuredOutput?: boolean
  reasoningOptions?: { type: string; values?: string[] }[]; cost?: { input?: number; output?: number; cache_read?: number }
}
export interface Directory { source: string; fetchedAt: string | null; stale: boolean; baseUrl?: string | null; models: DirectoryModel[] }
export interface Probe { remoteName: string; kind: string; at: string; elapsedMs: number; outcome: string; answer: string | null }
export interface Upstream extends Binding {
  catalogId?: string | null; probe?: Probe | null
  candidateModels?: string[]
  id: string; label: string; revision: number; active: Binding | null; reviewed: boolean
  health: 'unknown' | 'healthy' | 'unavailable'; checkedAt: string | null; discovered: string[]
}
export interface Model {
  name: string; label: string; upstreamId: string; remoteName: string; kind: 'chat' | 'embedding'
  capabilities?: Capabilities | null; capacity: number; allTenants: boolean; tenants: string[]; enabled: boolean; revision: number
}
export type UpstreamInput = Pick<Upstream, 'id' | 'label' | 'provider' | 'baseUrl' | 'credentialRef' | 'revision' | 'catalogId' | 'candidateModels'>
export type ModelInput = Omit<Model, 'enabled'>
export type UpstreamWrite = UpstreamInput & { configuredModels?: ModelInput[] }
export interface Catalog { upstreams: Upstream[]; models: Model[] }
export const loginUrl = '/auth/login?returnTo=%2Fadmin%2F'
const prefix = '/api/model-gateway'
export class RequestError extends Error {
  constructor(readonly status: number, readonly pointer = '') { super(String(status)) }
}
export function message(error: unknown) {
  if (!(error instanceof RequestError)) return '连接失败，请检查网络后重试。'
  if (error.status === 401) return '会话已过期，请重新登录。'
  if (error.status === 403) return '此账号没有平台管理权限。'
  if (error.pointer === '#/approval') return '此供应商的地址或凭据尚未在部署配置中生效。'
  if (error.pointer === '#/inUse') return '请先移除使用该供应商的模型。'
  if (error.pointer === '#/enabled') return '请先将模型下线。'
  if (error.status === 409) return '记录已被修改或编号已存在，请刷新后核对。'
  if (error.pointer === '#/credentialRef') return '请填写平台模型凭据引用。带凭据的供应商连接须使用 HTTPS。'
  if (error.pointer === '#/capabilities') return '请核对模态、思考档位和 Token 上限。'
  if (error.pointer === '#/candidateModels') return '请核对候选模型 ID，每项最长 200 个字符，最多保存 4096 项。'
  if (error.pointer === '#/models') return '供应商已核对，但模型配置没有一次保存成功。请检查开放范围、模型 ID 和版本。'
  if (error.pointer === '#/modules') return '请选择要批量修改的模块。'
  if (error.pointer === '#/tenants') return '请填写一个或多个有效的租户 UUID。'
  if (error.status === 400) return '请核对填写的编号、地址、容量和开放范围。'
  if (error.status === 404) return '模型组件未启用，或所选记录已移除。'
  return '模型服务暂时无法响应，请稍后重试。'
}
export function createApi(send: typeof fetch = fetch) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await send(path, { credentials: 'same-origin', cache: 'no-store', redirect: 'error', ...init })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      throw new RequestError(response.status, typeof detail?.pointer === 'string' ? detail.pointer : '')
    }
    return response.status === 204 ? undefined as T : await response.json() as T
  }
  async function write(path: string, method: string, data?: unknown) {
    const token = await request<{ headerName: string; token: string }>('/auth/csrf')
    const headers: Record<string, string> = { [token.headerName]: token.token }
    if (data !== undefined) { headers['Content-Type'] = 'application/json'; headers['Idempotency-Key'] = crypto.randomUUID() }
    await request<void>(path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) })
  }
  return {
    session: (signal?: AbortSignal) => request<Session>('/auth/session', { signal }),
    integrations: (signal?: AbortSignal) => request<Integrations>('/api/integrations/', { signal }),
    saveConnection: (connection: Connection, revision: number, accessId?: string, secret?: string) =>
      write('/api/integrations/connections/' + encodeURIComponent(connection.id), 'PUT', { connection, revision, accessId, secret }),
    saveTemplate: (template: DeliveryTemplate, revision: number) =>
      write('/api/integrations/templates/' + encodeURIComponent(template.id), 'PUT', { template, revision }),
    bindTemplate: (scene: Scene, templateId: string | null, revision: number) =>
      write('/api/integrations/routes/' + scene, 'PUT', { templateId, revision }),
    removeIntegration: (section: 'connections' | 'templates', id: string, revision: number) =>
      write('/api/integrations/' + section + '/' + encodeURIComponent(id), 'DELETE', { revision }),
    async catalog(signal?: AbortSignal): Promise<Catalog> {
      const [upstreams, models] = await Promise.all([request<Upstream[]>(prefix + '/upstreams', { signal }), request<Model[]>(prefix + '/models', { signal })])
      return { upstreams, models }
    },
    directory: (id: string, signal?: AbortSignal) => request<Directory>(prefix + '/provider-catalog/' + encodeURIComponent(id), { signal }),
    probe: (supplier: Upstream, remoteName: string, kind: Model['kind']) => write(prefix + '/upstreams/' + encodeURIComponent(supplier.id) + ':test-model', 'POST', { remoteName, kind, revision: supplier.revision }),
    saveUpstream: (input: UpstreamWrite) => {
      const { configuredModels, ...upstream } = input
      if (configuredModels?.length) {
        const path = prefix + '/upstreams' + (upstream.revision ? '/' + encodeURIComponent(upstream.id) + ':configure' : ':configure')
        return write(path, upstream.revision ? 'PUT' : 'POST', { upstream, models: configuredModels })
      }
      return write(prefix + '/upstreams' + (upstream.revision ? '/' + encodeURIComponent(upstream.id) : ''), upstream.revision ? 'PUT' : 'POST', upstream)
    },
    batchModels: (body: { models: { name: string; revision: number }[]; modules: string[]; capabilities: Capabilities | null; allTenants?: boolean; tenants?: string[] }) =>
      write(prefix + '/models:batch', 'POST', body),
    saveModel: (input: ModelInput) => write(prefix + '/models' + (input.revision ? '/' + encodeURIComponent(input.name) : ''), input.revision ? 'PUT' : 'POST', input),
    publish: (model: Model) => write(prefix + '/models/' + encodeURIComponent(model.name) + (model.enabled ? ':disable' : ':enable'), 'POST', { revision: model.revision }),
    remove: (resource: 'models' | 'upstreams', id: string, revision: number) => write(prefix + '/' + resource + '/' + encodeURIComponent(id), 'DELETE', { revision }),
    discover: (upstream: Upstream) => write(prefix + '/upstreams/' + encodeURIComponent(upstream.id) + ':sync', 'POST', { revision: upstream.revision }),
    async logout(): Promise<string> {
      const config = await request<{ endSessionPath?: string }>('/app-config.json')
      const path = config.endSessionPath
      if (path !== undefined && (!/^\/(?!\/)[a-zA-Z0-9_./-]+$/.test(path) || path.includes('..'))) throw new Error('invalid end-session path')
      await write('/auth/logout', 'POST')
      return path ?? '/admin/?signed-out'
    },
  }
}
export type ConsoleApi = ReturnType<typeof createApi>
