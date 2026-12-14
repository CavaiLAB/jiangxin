import manifest from '../application.json'
import { RequestError } from '@jx/platform/contracts'
import type {
  Capabilities,
  Catalog,
  Directory,
  DiscoverPreviewInput,
  DiscoverPreviewResult,
  Model,
  ModelGatewayApi,
  ModelInput,
  ProviderCatalogOverview,
  ProviderCatalogRefreshResult,
  Upstream,
  UpstreamWrite,
  VaultItemInput,
  VaultOverview,
  VaultRevealResult,
  VaultUpstreamOption,
  VaultVersionHistory,
} from './model/api'
import type { InferenceApi } from './inference/api'

export const COMPUTE_INFERENCE_APP_CODE = manifest.code

export interface PlatformModelRole {
  code: string
  permissions: string[]
  members: string[]
}

export interface PlatformModelRolesOverview {
  permissions: string[]
  roles: PlatformModelRole[]
}

export interface AppRoleGrantView {
  roleId: string
  roleCode: string
  roleName: string
  category: string
  isSystem: boolean
  appAuthorized: boolean
  menuCodes: string[]
  buttonCodes: string[]
}

export interface AppGrantsOverview {
  appCode: string
  appName: string
  menus: {
    id: string
    code: string
    name: string
    buttons: { id: string; code: string; name: string }[]
  }[]
  roles: AppRoleGrantView[]
}

export interface SaveAppRoleGrantInput {
  roleId: string
  appAuthorized: boolean
  menuCodes: string[]
  buttonCodes: string[]
}

export interface ComputeInferenceSpaceItem {
  tenantId: string
  code: string
  name: string
  status: string
}

export interface ComputeInferenceApi {
  readonly model: ModelGatewayApi
  readonly inference: InferenceApi
  platformModelRoles(signal?: AbortSignal): Promise<PlatformModelRolesOverview>
  savePlatformModelRole(role: PlatformModelRole): Promise<void>
  spaces(signal?: AbortSignal): Promise<{ items: ComputeInferenceSpaceItem[] }>
  appGrants(tenantId: string, signal?: AbortSignal): Promise<AppGrantsOverview>
  saveAppRoleGrant(tenantId: string, input: SaveAppRoleGrantInput): Promise<AppGrantsOverview>
}

interface CsrfReply {
  token: string
  headerName?: string
}

export function createComputeInferenceApi(send: typeof fetch = fetch): ComputeInferenceApi {
  const prefix = '/api/model-gateway'
  const segment = (id: string) => '/' + encodeURIComponent(id)
  const query = (path: string, params: object = {}) => {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') search.set(key, String(value))
    }
    return search.size ? path + '?' + search.toString() : path
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await send(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      ...init,
    })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      throw new RequestError(
        response.status,
        typeof detail?.pointer === 'string' ? detail.pointer : '',
        typeof detail?.error?.code === 'string' ? detail.error.code : undefined,
        response.headers.get('X-Quota-Reset') ?? undefined,
      )
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
  }

  async function csrfHeader(signal?: AbortSignal): Promise<Record<string, string>> {
    const reply = await request<CsrfReply>('/auth/csrf', { signal })
    const header = typeof reply.headerName === 'string' && reply.headerName.trim()
      ? reply.headerName.trim()
      : 'X-CSRF-Token'
    return { [header]: reply.token }
  }

  async function write<T = void>(path: string, method: string, data?: unknown, signal?: AbortSignal): Promise<T> {
    const headers = await csrfHeader(signal)
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers['Idempotency-Key'] = crypto.randomUUID()
    }
    return request<T>(path, {
      method,
      headers,
      signal,
      body: data === undefined ? undefined : JSON.stringify(data),
    })
  }

  const forUpstream = (id: string, resource: string) => prefix + '/upstreams' + segment(id) + resource
  const forDeployment = (id: string, deployment: number, resource: string) =>
    forUpstream(id, '/deployments/' + String(deployment) + resource)

  const model: ModelGatewayApi = {
    playgroundModels: signal => request('/api/models/v1/models', { signal }),
    playgroundQuota: signal => request('/api/models/me/quota', { signal }),
    playgroundChat: (modelId, messages) =>
      write('/api/models/v1/chat/completions', 'POST', { model: modelId, messages, stream: false }),
    async catalog(signal?: AbortSignal): Promise<Catalog> {
      const [upstreams, models] = await Promise.all([
        request<Upstream[]>(prefix + '/upstreams', { signal }),
        request<Model[]>(prefix + '/models', { signal }),
      ])
      return { upstreams, models }
    },
    directory: (id: string, signal?: AbortSignal, refresh?: boolean) =>
      request<Directory>(query(prefix + '/provider-catalog' + segment(id), refresh ? { refresh: 'true' } : {}), { signal }),
    providerCatalog: (signal?: AbortSignal, refresh?: boolean) =>
      request<ProviderCatalogOverview>(query(prefix + '/provider-catalog', refresh ? { refresh: 'true' } : {}), { signal }),
    refreshProviderCatalog: () =>
      write<ProviderCatalogRefreshResult>(prefix + '/provider-catalog:refresh', 'POST', {}),
    discoverPreview: (input: DiscoverPreviewInput) =>
      write<DiscoverPreviewResult>(prefix + '/upstreams:discover-preview', 'POST', input),
    vaultItems: (signal?: AbortSignal) => request<VaultOverview>(prefix + '/vault/items', { signal }),
    vaultUpstreamOptions: (signal?: AbortSignal) =>
      request<VaultUpstreamOption[]>(prefix + '/vault/upstream-options', { signal }),
    vaultVersions: (id: string, signal?: AbortSignal) =>
      request<VaultVersionHistory>(prefix + '/vault/items' + segment(id) + '/versions', { signal }),
    saveVaultItem: (input: VaultItemInput, isUpdate?: boolean) =>
      write(prefix + '/vault/items' + (isUpdate ? segment(input.id) : ''), isUpdate ? 'PUT' : 'POST', input),
    rollbackVaultItem: (id: string, targetVersion: number, revision: number) =>
      write(prefix + '/vault/items' + segment(id) + ':rollback', 'POST', { targetVersion, revision }),
    revealVaultItem: (id: string, key?: string) =>
      write<VaultRevealResult>(prefix + '/vault/items' + segment(id) + ':reveal', 'POST', key ? { key } : {}),
    deleteVaultItem: (id: string, revision: number) =>
      write(prefix + '/vault/items' + segment(id), 'DELETE', { revision }),
    probe: (supplier: Upstream, remoteName: string, kind: Model['kind']) =>
      write(prefix + '/upstreams' + segment(supplier.id) + ':test-model', 'POST', {
        remoteName,
        kind,
        revision: supplier.revision,
      }),
    saveUpstream: (input: UpstreamWrite) => {
      const { configuredModels, ...upstream } = input
      if (configuredModels?.length) {
        const path = prefix + '/upstreams' + (upstream.revision ? segment(upstream.id) + ':configure' : ':configure')
        return write(path, upstream.revision ? 'PUT' : 'POST', { upstream, models: configuredModels })
      }
      return write(
        prefix + '/upstreams' + (upstream.revision ? segment(upstream.id) : ''),
        upstream.revision ? 'PUT' : 'POST',
        upstream,
      )
    },
    batchModels: (body: {
      models: { name: string; revision: number }[]
      modules: string[]
      capabilities: Capabilities | null
      allTenants?: boolean
      tenants?: string[]
    }) => write(prefix + '/models:batch', 'POST', body),
    saveModel: (input: ModelInput) =>
      write(prefix + '/models' + (input.revision ? segment(input.name) : ''), input.revision ? 'PUT' : 'POST', input),
    publish: (m: Model) =>
      write(prefix + '/models' + segment(m.name) + (m.enabled ? ':disable' : ':enable'), 'POST', { revision: m.revision }),
    remove: (resource: 'models' | 'upstreams', id: string, revision: number) =>
      write(prefix + '/' + resource + segment(id), 'DELETE', { revision }),
    discover: (upstream: Upstream) =>
      write(prefix + '/upstreams' + segment(upstream.id) + ':sync', 'POST', { revision: upstream.revision }),
  }

  const inference: InferenceApi = {
    access: signal => request(prefix + '/inference/access', { signal }),
    fileNodes: (id, signal) => request(forUpstream(id, '/model-files/nodes'), { signal }),
    files: (id, signal) => request(forUpstream(id, '/model-files'), { signal }),
    file: (id, modelId, signal) => request(query(forUpstream(id, '/model-files'), { modelId }), { signal }),
    download: (id, input) => write(forUpstream(id, '/model-files:download'), 'POST', input),
    register: (id, input) => write(forUpstream(id, '/model-files:register'), 'POST', input),
    cardScheduling: (id, gpu, signal) => request(forUpstream(id, '/accelerators' + segment(gpu) + '/scheduling'), { signal }),
    deploymentScheduling: (id, deployment, signal) => request(forDeployment(id, deployment, '/scheduling'), { signal }),
    receipts: (upstream, day, signal) => request(query(prefix + '/inference/usage/requests', { upstream, day }), { signal }),
    trace: (receipt, signal) => request(prefix + '/inference/usage/requests' + segment(receipt) + '/trace', { signal }),
    overview: (id, signal) => request(forUpstream(id, '/overview'), { signal }),
    metrics: (id, range, signal) => request(query(forUpstream(id, '/metrics'), { range }), { signal }),
    usage: (groupBy, day, signal) => request(query(prefix + '/inference/usage', { groupBy, day }), { signal }),
    limits: signal => request(prefix + '/limits', { signal }),
    saveLimit: (scope, input) => write(prefix + '/limits' + segment(scope), 'PUT', input),
    reconciledUsage: (id, day, signal) => request(query(forUpstream(id, '/usage'), { day }), { signal }),
    nodes: (id, signal) => request(forUpstream(id, '/nodes'), { signal }),
    accelerators: (id, signal) => request(forUpstream(id, '/accelerators'), { signal }),
    setScheduling: (id, node, cordon) =>
      write(forUpstream(id, '/nodes' + segment(node) + (cordon ? ':cordon' : ':uncordon')), 'POST', {}),
    deployments: (id, signal) => request(forUpstream(id, '/deployments'), { signal }),
    instances: (id, deployment, signal) => request(forDeployment(id, deployment, '/instances'), { signal }),
    logs: (id, deployment, signal) => request(forDeployment(id, deployment, '/logs'), { signal }),
    models: (id, signal) => request(forUpstream(id, '/deployment-models'), { signal }),
    templates: (id, page, q, signal) => request(query(forUpstream(id, '/templates'), { page, q }), { signal }),
    evaluate: (id, input) => write(forUpstream(id, '/deployments:evaluate'), 'POST', input),
    deploy: (id, input) => write(forUpstream(id, '/deployments'), 'POST', input),
    scale: (id, deployment, replicas) => write(forDeployment(id, deployment, ':scale'), 'POST', { replicas }),
    retire: (id, deployment, operation) => write(forDeployment(id, deployment, ':retire'), 'POST', { operation }),
    publish: (id, deployment) => write(forDeployment(id, deployment, ':publish'), 'POST', {}),
  }

  return {
    model,
    inference,
    platformModelRoles: signal => request<PlatformModelRolesOverview>(prefix + '/platform-roles', { signal }),
    savePlatformModelRole: role => write(prefix + '/platform-roles' + segment(role.code), 'PUT', role),
    spaces: async signal => {
      try {
        return await request<{ items: ComputeInferenceSpaceItem[] }>('/api/integrations/org-console/spaces', { signal })
      } catch (err) {
        if (err instanceof RequestError && err.status === 404) return { items: [] }
        throw err
      }
    },
    appGrants: (tenantId, signal) =>
      request<AppGrantsOverview>(
        `/api/integrations/org-console/${encodeURIComponent(tenantId)}/apps/${encodeURIComponent(COMPUTE_INFERENCE_APP_CODE)}/grants`,
        { signal },
      ),
    saveAppRoleGrant: (tenantId, input) =>
      write<AppGrantsOverview>(
        `/api/integrations/org-console/${encodeURIComponent(tenantId)}/apps/${encodeURIComponent(COMPUTE_INFERENCE_APP_CODE)}/grants`,
        'PUT',
        input,
      ),
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.computeInferenceApi': ComputeInferenceApi
  }
}
