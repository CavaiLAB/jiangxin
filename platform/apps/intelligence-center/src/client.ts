import manifest from '../application.json'
import { RequestError, type OperationsApi } from '@jx/console-workbench'

export const INTELLIGENCE_CENTER_APP_CODE = manifest.code

export type IntelligenceCenterApi = Partial<OperationsApi>

interface CsrfReply {
  token: string
  headerName?: string
}

export function createIntelligenceCenterApi(send: typeof fetch = fetch): IntelligenceCenterApi {
  const prefix = '/api/model-gateway'
  const integrationsPath = '/api/integrations/'
  const spaces = integrationsPath + 'org-console/spaces'
  const services = integrationsPath + 'agent-services'
  const mcpPath = integrationsPath + 'mcp-services'
  const marketPath = integrationsPath + 'marketplace'
  const segment = (id: string) => '/' + encodeURIComponent(id)
  const org = (tenant: string, path: string) => integrationsPath + 'org-console' + segment(tenant) + path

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
      )
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
  }

  async function read<T>(path: string, fallback: T, signal?: AbortSignal): Promise<T> {
    try {
      return await request<T>(path, { signal })
    } catch (error) {
      if (error instanceof RequestError && error.status === 404) return fallback
      throw error
    }
  }

  async function write<T = void>(path: string, method: string, data?: unknown, signal?: AbortSignal): Promise<T> {
    const csrf = await request<CsrfReply>('/auth/csrf', { signal })
    const header = typeof csrf.headerName === 'string' && csrf.headerName.trim() ? csrf.headerName.trim() : 'X-CSRF-Token'
    const headers: Record<string, string> = { [header]: csrf.token }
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

  const save = <T>(path: string, input: unknown, id?: string) =>
    write<T>(id ? path + segment(id) : path, id ? 'PUT' : 'POST', input)

  return {
    spaces: signal => read(spaces, { items: [] }, signal),
    organizationDirectory: (tenant, signal) =>
      read(org(tenant, '/directory'), { organizations: [], positions: [], groups: [] }, signal),
    rbac: (tenant, signal) =>
      read(org(tenant, '/rbac'), { roles: [], identities: [], actions: [], permissionGroups: [] }, signal),
    appGrants: (tenant, appCode, signal) =>
      request(org(tenant, '/apps' + segment(appCode) + '/grants'), { signal }),
    saveAppRoleGrant: (tenant, appCode, input) =>
      write(org(tenant, '/apps' + segment(appCode) + '/grants'), 'PUT', input),
    agentServices: signal => read(services, { items: [] }, signal),
    saveAgentService: (input, id) => save(services, input, id),
    deleteAgentService: id => write(services + segment(id), 'DELETE'),
    mcpServices: (tenantId, signal) => read(query(mcpPath, { tenantId }), { items: [] }, signal),
    discoverMcpService: input => write(mcpPath + '/discover', 'POST', input),
    saveMcpService: (input, id) => save(mcpPath, input, id),
    deleteMcpService: id => write(mcpPath + segment(id), 'DELETE'),
    probeMcpService: (id, input) => write(mcpPath + segment(id) + '/probe', 'POST', input ?? {}),
    saveMcpPolicy: (id, input) => write(mcpPath + segment(id) + '/policy', 'PUT', input),
    setMcpTenantEnabled: (id, tenantId, input) => write(mcpPath + segment(id) + '/tenant' + segment(tenantId), 'PUT', input),
    parseApiMcpDefinition: input => write(mcpPath + '/api-preview/parse', 'POST', input),
    testApiMcpTool: (input, connectorId) => write(query(mcpPath + '/api-preview/test-call', { connectorId }), 'POST', input),
    marketplace: (tenantId, signal) => read(query(marketPath, { tenantId }), { packages: [], submissions: [], sources: [] }, signal),
    scanMarketplacePackage: input => write(marketPath + '/packages/scan', 'POST', input),
    importMarketplacePackage: input => write(marketPath + '/packages/import', 'POST', input),
    updateMarketplacePackage: (id, input) => write(marketPath + '/packages' + segment(id), 'PUT', input),
    deleteMarketplacePackage: id => write(marketPath + '/packages' + segment(id), 'DELETE'),
    saveTenantPluginPolicy: (tenantId, packageId, input) =>
      write(marketPath + '/policy' + segment(tenantId) + segment(packageId), 'PUT', input),
    createMarketplaceSubmission: input => write(marketPath + '/submissions', 'POST', input),
    reviewMarketplaceSubmission: (id, approve, reviewNote) =>
      write(marketPath + '/submissions' + segment(id) + (approve ? '/approve' : '/reject'), 'POST', { reviewNote }),
    saveMarketplaceSource: (input, id) => save(marketPath + '/sources', input, id),
    quotas: (tenantId, signal) =>
      read(query(prefix + '/quotas', { tenantId }), {
        policy: { scopeKey: tenantId || 'platform', tenantId: tenantId || null, defaultTierId: 'standard', enforceQuota: true, revision: 0 },
        tiers: [],
        assignments: [],
      }, signal),
    saveQuotaTier: (input, id) => write(prefix + '/quotas/tiers' + (id ? segment(id) : ''), id ? 'PUT' : 'POST', input),
    deleteQuotaTier: (id, revision) => write(prefix + '/quotas/tiers' + segment(id), 'DELETE', { revision }),
    saveQuotaPolicy: input => write(prefix + '/quotas/policy', 'PUT', input),
    saveUserQuota: (subject, input) => write(prefix + '/quotas/users' + segment(subject), 'PUT', input),
    usageOverview: (params, signal) =>
      read(query(prefix + '/usage/overview', params), {
        windowDays: params?.days ?? 30,
        cutoffDay: '',
        today: '',
        summary: {
          totalTokens: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, totalCredits: 0,
          totalRequests: 0, activeUsers: 0, registeredUsers: 0, peakDailyTokens: 0, peakDay: null,
          maxTaskDurationMs: 0, fastModePercent: 0, topReasoningEffort: 'none', topReasoningPercent: 0,
        },
        dailySeries: [],
        models: [],
        efforts: [],
        users: [],
      }, signal),
    userUsageProfile: (subject, params, signal) => request(query(prefix + '/usage/users' + segment(subject), params), { signal }),
    dataReportsOverview: (params, signal) => request(query(prefix + '/reports/overview', params), { signal }),
    aiUsageAnalytics: (params, signal) => request(query(prefix + '/analytics/ai-usage', params), { signal }),
    userCreditsLedger: (subject, params, signal) =>
      request(query(prefix + '/analytics/users' + segment(subject) + '/credits-ledger', params), { signal }),
    aiCallLogs: (params, signal) =>
      read(query(prefix + '/analytics/calls', params), { total: 0, offset: 0, limit: 50, items: [] }, signal),
    sessionTrajectory: (sessionId, params, signal) =>
      request(query(prefix + '/analytics/sessions' + segment(sessionId) + '/trajectory', params), { signal }),
    dshRuntime: (tenantId, signal) => request(query(prefix + '/dsh-runtime', { tenantId }), { signal }),
    saveDshRuntime: input => write(prefix + '/dsh-runtime', 'PUT', input),
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.intelligenceCenterApi': IntelligenceCenterApi
  }
}
