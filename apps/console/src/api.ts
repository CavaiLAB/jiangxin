export interface Session { subject: string; displayName?: string | null; tenantId?: string | null }
export type Provider = 'openai-compatible' | 'gpustack'
export interface Binding { provider: Provider; baseUrl: string; credentialRef: string | null }
export interface Upstream extends Binding {
  id: string; label: string; revision: number; active: Binding | null; reviewed: boolean
  health: 'unknown' | 'healthy' | 'unavailable'; checkedAt: string | null; discovered: string[]
}
export interface Model {
  name: string; label: string; upstreamId: string; remoteName: string; kind: 'chat' | 'embedding'
  capacity: number; allTenants: boolean; tenants: string[]; enabled: boolean; revision: number
}
export type UpstreamInput = Pick<Upstream, 'id' | 'label' | 'provider' | 'baseUrl' | 'credentialRef' | 'revision'>
export type ModelInput = Omit<Model, 'enabled'>
export interface Catalog { upstreams: Upstream[]; models: Model[] }
export const loginUrl = '/auth/login?returnTo=%2Fadmin%2F'
const prefix = '/api/model-gateway'
export class RequestError extends Error {
  constructor(readonly status: number, readonly pointer = '') { super(String(status)) }
}
export function message(error: unknown) {
  if (!(error instanceof RequestError)) return '连接失败，请检查网络后重试。'
  if (error.status === 401) return '会话已过期，请重新登录。'
  if (error.status === 403) return '此账号没有模型服务管理权限。'
  if (error.pointer === '#/approval') return '该上游的出口尚未获批。'
  if (error.pointer === '#/inUse') return '请先移除使用该上游的模型。'
  if (error.pointer === '#/enabled') return '请先将模型下线。'
  if (error.status === 409) return '记录已被修改或编号已存在，请刷新后核对。'
  if (error.pointer === '#/credentialRef') return '请填写平台模型凭据引用。有凭据的上游须使用 HTTPS。'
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
    session: () => request<Session>('/auth/session'),
    async catalog(): Promise<Catalog> {
      const [upstreams, models] = await Promise.all([request<Upstream[]>(prefix + '/upstreams'), request<Model[]>(prefix + '/models')])
      return { upstreams, models }
    },
    saveUpstream: (input: UpstreamInput) => write(prefix + '/upstreams' + (input.revision ? '/' + encodeURIComponent(input.id) : ''), input.revision ? 'PUT' : 'POST', input),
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
