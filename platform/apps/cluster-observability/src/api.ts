import manifest from '../application.json'
import type {} from '@deepseek-ai/cordis'
import { RequestError } from '@jx/platform/contracts'
import type {
  ClusterLogsData,
  ClusterLogsQuery,
  ClusterMetricsData,
  ClusterNodesData,
  ClusterObservabilityConfigView,
  ClusterObservabilityConfigWriteInput,
  ClusterObservabilityProbeResult,
  ClusterObsPermissions,
  ClusterOverviewData,
  ClusterTracesData,
  ClusterTracesQuery,
  NodeScheduleUpdateResult,
} from './types'

export const CLUSTER_OBS_APP_CODE = manifest.code
export const CLUSTER_OBS_API_BASE = '/api/integrations/cluster-observability'

export class ClusterObsApiError extends Error {
  readonly status: number
  readonly code: string
  readonly pointer: string

  constructor(status: number, code: string, message: string, pointer = '') {
    super(message)
    this.name = 'ClusterObsApiError'
    this.status = status
    this.code = code
    this.pointer = pointer
  }
}

interface CsrfTokenReply {
  token: string
  headerName?: string
}

function toQuery(params: object): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '' && value !== false) {
      qs.set(key, String(value))
    }
  }
  const str = qs.toString()
  return str ? `?${str}` : ''
}

export interface ClusterObservabilityApi {
  permissions(signal?: AbortSignal): Promise<ClusterObsPermissions>
  overview(signal?: AbortSignal): Promise<ClusterOverviewData>
  nodes(signal?: AbortSignal): Promise<ClusterNodesData>
  cordonNode(nodeName: string): Promise<NodeScheduleUpdateResult>
  uncordonNode(nodeName: string): Promise<NodeScheduleUpdateResult>
  metrics(signal?: AbortSignal): Promise<ClusterMetricsData>
  logs(query?: ClusterLogsQuery, signal?: AbortSignal): Promise<ClusterLogsData>
  traces(query?: ClusterTracesQuery, signal?: AbortSignal): Promise<ClusterTracesData>
  config(signal?: AbortSignal): Promise<ClusterObservabilityConfigView>
  saveConfig(input: ClusterObservabilityConfigWriteInput): Promise<ClusterObservabilityConfigView>
  probe(draft?: Partial<ClusterObservabilityConfigWriteInput>): Promise<ClusterObservabilityProbeResult>
}

export function createClusterObservabilityApi(send: typeof fetch = fetch): ClusterObservabilityApi {
  async function fetchCsrf(signal?: AbortSignal): Promise<Record<string, string>> {
    const res = await send('/auth/csrf', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    })
    if (res.status === 401) throw new RequestError(401)
    if (!res.ok) throw new ClusterObsApiError(res.status, 'CSRF_FAILED', '无法获取防伪令牌，请刷新页面重试。')
    const payload = (await res.json()) as CsrfTokenReply
    const header = typeof payload.headerName === 'string' && payload.headerName.trim()
      ? payload.headerName.trim()
      : 'X-CSRF-Token'
    return { [header]: payload.token }
  }

  async function requestUrl<T>(method: string, fullUrl: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const isRead = method === 'GET' || method === 'HEAD'
    const headers: Record<string, string> = isRead ? {} : await fetchCsrf(signal)
    let serialized: BodyInit | undefined
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers['Idempotency-Key'] = crypto.randomUUID()
      serialized = JSON.stringify(body)
    }

    const res = await send(fullUrl, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers,
      body: serialized,
      signal,
    })

    if (res.status === 401) {
      throw new RequestError(401)
    }

    if (!res.ok) {
      let code = String(res.status)
      let message = res.statusText || '请求失败'
      let pointer = ''
      try {
        const problem = (await res.json()) as Record<string, unknown>
        if (typeof problem.code === 'string') code = problem.code
        else if (typeof (problem.error as { code?: unknown } | undefined)?.code === 'string') {
          code = (problem.error as { code: string }).code
        }
        if (typeof problem.pointer === 'string') pointer = problem.pointer
        if (typeof problem.message === 'string') message = problem.message
        else if (typeof problem.detail === 'string') message = problem.detail
        else if (typeof problem.title === 'string') message = problem.title
      } catch {
        // 保留 HTTP 状态码描述
      }
      throw new ClusterObsApiError(res.status, code, message, pointer)
    }

    if (res.status === 204) return undefined as T
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return requestUrl<T>(method, `${CLUSTER_OBS_API_BASE}${path}`, body, signal)
  }

  return {
    permissions: signal =>
      requestUrl<ClusterObsPermissions>(
        'GET',
        `/api/integrations/apps/${encodeURIComponent(CLUSTER_OBS_APP_CODE)}/me/permissions`,
        undefined,
        signal,
      ),
    overview: signal => request<ClusterOverviewData>('GET', '/overview', undefined, signal),
    nodes: signal => request<ClusterNodesData>('GET', '/nodes', undefined, signal),
    cordonNode: nodeName =>
      request<NodeScheduleUpdateResult>('POST', `/nodes/${encodeURIComponent(nodeName)}/cordon`, {}),
    uncordonNode: nodeName =>
      request<NodeScheduleUpdateResult>('POST', `/nodes/${encodeURIComponent(nodeName)}/uncordon`, {}),
    metrics: signal => request<ClusterMetricsData>('GET', '/metrics', undefined, signal),
    logs: (query = {}, signal) =>
      request<ClusterLogsData>('GET', `/logs${toQuery(query)}`, undefined, signal),
    traces: (query = {}, signal) =>
      request<ClusterTracesData>('GET', `/traces${toQuery(query)}`, undefined, signal),
    config: signal => request<ClusterObservabilityConfigView>('GET', '/config', undefined, signal),
    saveConfig: input => request<ClusterObservabilityConfigView>('PUT', '/config', input),
    probe: (draft = {}) => request<ClusterObservabilityProbeResult>('POST', '/probe', draft),
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.clusterObservabilityApi': ClusterObservabilityApi
  }
}
