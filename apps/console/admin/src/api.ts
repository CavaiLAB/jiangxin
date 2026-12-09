import { connectionSessions, standardCsrfHeader, type CsrfReply } from '../../shared/connection-session.ts'
import { connectorSegment, type ConnectorAdminApi, type Grants, type Items, type Revocation, type TenantConnector, type UsageReport, type WorkspaceSession } from '@jx/connections/types'
import type {
  Connection, DeliveryTemplate, EnterpriseProfile, EnterpriseProfileInput, Integrations, IntegrationsApi, LoginMethodSettings, LoginMethodSettingsInput, Scene,
  TestEmailInput, TestEmailResult,
} from '@jx/integrations'
import type {
  Capabilities, Catalog, Directory, Model, ModelGatewayApi, ModelInput, Upstream, UpstreamWrite,
} from '@jx/model-services'
import { RequestError } from '@jx/platform/contracts'

export { RequestError }
export {
  message,
  type Binding,
  type Capabilities,
  type Catalog,
  type CreditRates,
  type CreditWindow,
  type Credits,
  type Directory,
  type DirectoryModel,
  type Model,
  type ModelGatewayApi,
  type ModelInput,
  type Probe,
  type Provider,
  type Upstream,
  type UpstreamInput,
  type UpstreamWrite,
} from '@jx/model-services'
export type {
  Channel, Connection, DeliveryTemplate, EnterpriseProfile, EnterpriseProfileInput, Integrations, IntegrationsApi, IntegrationTab, LoginMethodSettings, LoginMethodSettingsInput, Scene,
  TestEmailInput, TestEmailResult,
} from '@jx/integrations'

export interface Session {
  subject: string
  identityRevision?: number | null
  kind?: string
  membershipId?: string | null
  displayName?: string | null
  tenantId?: string | null
}

export const loginUrl = '/auth/login?returnTo=%2Fadmin%2F'
const prefix = '/api/model-gateway'

export interface ConsoleApi extends ModelGatewayApi, IntegrationsApi, ConnectorAdminApi {
  session(signal?: AbortSignal): Promise<Session>
  logout(): Promise<string>
}

export function createApi(send: typeof fetch = fetch): ConsoleApi {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await send(path, { credentials: 'same-origin', cache: 'no-store', redirect: 'error', ...init })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      throw new RequestError(response.status, typeof detail?.pointer === 'string' ? detail.pointer : '')
    }
    return response.status === 204 ? undefined as T : await response.json() as T
  }
  const session = (signal?: AbortSignal) => request<Session>('/auth/session', { signal })
  const csrf = (signal?: AbortSignal) => request<CsrfReply>('/auth/csrf', { signal })
  const snapshot = (current: WorkspaceSession) => ({ subject: current.subject, tenant: current.tenantId, member: current.membershipId, revision: current.identityRevision })
  const views = connectionSessions(async signal => {
    const current = await session(signal)
    if (current.kind !== 'user' || !current.tenantId || !current.membershipId) throw new RequestError(403)
    return snapshot(current)
  }, csrf)
  async function write<T = void>(path: string, method: string, data?: unknown, signal?: AbortSignal, bound?: Record<string, string>): Promise<T> {
    const headers = bound ?? standardCsrfHeader(await csrf(signal))
    if (data !== undefined) { headers['Content-Type'] = 'application/json'; headers['Idempotency-Key'] = crypto.randomUUID() }
    return request<T>(path, { method, headers, signal, body: data === undefined ? undefined : JSON.stringify(data) })
  }
  return {
    session,
    openAdminView: (expected, signal) => views.open(signal, snapshot(expected)),
    tenantConnectors: signal => request<Items<TenantConnector>>('/api/connections/admin/connectors', { signal }),
    tenantConnectionUsage: signal => request<UsageReport>('/api/connections/admin/usage', { signal }),
    memberGrants: (offset, limit, signal) => request<Grants>('/api/connections/admin/grants?offset=' + offset + '&limit=' + limit, { signal }),
    async setConnectorEnabled(id, enabled, revision, view, operation) {
      const path = '/api/connections/admin/connectors/' + connectorSegment(id)
      const signal = AbortSignal.any([view.signal, operation])
      return write(path, 'PUT', { enabled, expected_revision: revision }, signal, await views.authorize(view, signal))
    },
    async revokeConnection(id, view, operation) {
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new Error('成员连接编号无效')
      const signal = AbortSignal.any([view.signal, operation])
      return write<Revocation>('/api/connections/admin/grants/' + id + ':revoke', 'POST', undefined, signal, await views.authorize(view, signal))
    },
    integrations: (signal?: AbortSignal) => request<Integrations>('/api/integrations/', { signal }),
    saveConnection: (connection: Connection, revision: number, accessId?: string, secret?: string) =>
      write('/api/integrations/connections/' + encodeURIComponent(connection.id), 'PUT', { connection, revision, accessId, secret }),
    saveTemplate: (template: DeliveryTemplate, revision: number) =>
      write('/api/integrations/templates/' + encodeURIComponent(template.id), 'PUT', { template, revision }),
    bindTemplate: (scene: Scene, templateId: string | null, revision: number) =>
      write('/api/integrations/routes/' + scene, 'PUT', { templateId, revision }),
    removeIntegration: (section: 'connections' | 'templates', id: string, revision: number) =>
      write('/api/integrations/' + section + '/' + encodeURIComponent(id), 'DELETE', { revision }),
    testEmail: (input: TestEmailInput) => write<TestEmailResult>('/api/integrations/test-email', 'POST', input),
    loginMethods: (signal?: AbortSignal) => request<LoginMethodSettings>('/api/integrations/login-methods', { signal }),
    saveLoginMethods: (input: LoginMethodSettingsInput) => write('/api/integrations/login-methods', 'PUT', input),
    enterprise: (signal?: AbortSignal) => request<EnterpriseProfile>('/api/integrations/enterprise', { signal }),
    saveEnterprise: (input: EnterpriseProfileInput) => write('/api/integrations/enterprise', 'PUT', input),
    async catalog(signal?: AbortSignal): Promise<Catalog> {
      const [upstreams, models] = await Promise.all([request<Upstream[]>(prefix + '/upstreams', { signal }), request<Model[]>(prefix + '/models', { signal })])
      return { upstreams, models }
    },
    directory: (id: string, signal?: AbortSignal) => request<Directory>(prefix + '/provider-catalog/' + encodeURIComponent(id), { signal }),
    probe: (supplier: Upstream, remoteName: string, kind: Model['kind']) =>
      write(prefix + '/upstreams/' + encodeURIComponent(supplier.id) + ':test-model', 'POST', { remoteName, kind, revision: supplier.revision }),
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
    // 退出：一次 POST /auth/logout 完成。Kun 网关的退出接口先结束身份服务里的那次登录，再删网关自己的会话；
    // 身份服务连不上时它回 502、会话保留，这里抛错，页面提示重试，不落到「已退出」。
    async logout(): Promise<string> {
      const path = await endSessionPath()
      await write('/auth/logout', 'POST')
      return path ?? '/admin/?signed-out'
    },
  }

  // 过渡用的老路，可选：站点的 /app-config.json 里配了同源的 endSessionPath 时，退出以后把页面带到那个地址。
  // 只给网关还没有换上「退出时连身份服务一起退」的部署用；这个文件读不到、不是 JSON、没配这一项，都按没配处理，不影响退出。
  // 部署的 Kun 都带上这项行为以后，这一段连同站点里的这项配置一起删掉。
  async function endSessionPath(): Promise<string | undefined> {
    let config: { endSessionPath?: unknown } | null
    try { config = await request<{ endSessionPath?: unknown } | null>('/app-config.json') } catch { return undefined }
    const path = config?.endSessionPath
    if (path === undefined || path === null) return undefined
    if (typeof path !== 'string' || !/^\/(?!\/)[a-zA-Z0-9_./-]+$/.test(path) || path.includes('..')) throw new Error('invalid end-session path')
    return path
  }
}
