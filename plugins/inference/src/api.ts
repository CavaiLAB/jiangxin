import type {} from '@deepseek-ai/cordis'

export type Permission = 'compute:read' | 'compute:manage' | 'deployment:read' | 'deployment:write' | 'deployment:retire' | 'deployment:logs' | 'usage:read' | 'model:write'
export const permissionName = (permission: Permission) => 'qian.model-gateway:' + permission
export interface InferenceAccess { permissions: string[]; upstreams: { id: string; label: string }[] }
export interface Items<T> { items: T[] }
export interface Node {
  uuid: string; name: string; state: string; scheduling: string; runtime_driver?: string
}
export interface Accelerator {
  uuid: string; index: number; name: string; node_uuid: string; node_name: string; schedulable: boolean
  available_bytes?: number; allocated_bytes?: number; foreign_bytes?: number; memory_total_bytes?: number
  load?: { memory_used_bytes?: number; utilization_pct?: number }; health_status?: string
}
export interface Deployment {
  id: number; name: string; servedName: string; state: string; desiredReplicas: number; readyReplicas: number; health: string
}
export interface Instance {
  uuid: string; node_uuid: string; state: string; gpu_indexes?: number[]; replica?: number
}
export interface DeployInput {
  name: string; servedName: string; modelId: number; templateId: number; templateSource: string; templateSpec: string
  engine: string; nodeId: string; gpuIndexes: number[]; replicas: number
}
export interface InferenceModel { id: number; name: string; source_id?: string; weight_gib?: number }
export interface TemplateSpec { name: string; source: string; engine: string }
export interface Template { id: number; modelId: string; label: string; specs: TemplateSpec[] }
export interface Templates extends Items<Template> { total: number; page: number; pageSize: number }
export interface Estimate { ok: boolean; model_weight_bytes?: number; memory?: unknown; vram?: unknown; errors?: { code?: string; field?: string }[] }
export interface Overview { nodes: Items<Node>; accelerators: Items<Accelerator>; deployments: Deployment[] }
export interface Series { labels?: Record<string, string>; points?: ([number, number | null] | { value?: number; ts_ms?: number })[] }
export interface Distribution { x: number; y: number; n: number }
export interface Metrics {
  monitor: { stale?: boolean }
  distribution: { input_output?: Distribution[]; uncached_ttft?: Distribution[] }
  running: Items<Series>; kv: Items<Series>; gpuUtilization: Items<Series>; gpuMemory: Items<Series>; latency: Items<Series>
}
export type UsageGroup = 'workspace' | 'member' | 'model'
export interface UsageRow { id: string; requests: number; inputTokens: number; outputTokens: number; credits?: number | null }
export interface ComparedUsage { servedName: string; kun: { requests: number; inputTokens: number; outputTokens: number }; gpuWorks: { requests: number; inputTokens: number; outputTokens: number } }
export interface Log { id?: number | string; ts?: number | string; ts_ms?: number; instance_uuid?: string; level?: string; line?: string; text?: string; message?: string }
export interface InferenceEvent { id?: number | string; code?: string; at_ms?: number; created_at?: string; message?: string }

export interface InferenceApi {
  access(signal?: AbortSignal): Promise<InferenceAccess>
  overview(upstream: string, signal?: AbortSignal): Promise<Overview>
  metrics(upstream: string, range: string, signal?: AbortSignal): Promise<Metrics>
  usage(group: UsageGroup, day: string, signal?: AbortSignal): Promise<Items<UsageRow>>
  reconciledUsage(upstream: string, day: string, signal?: AbortSignal): Promise<{ rows: ComparedUsage[] }>
  nodes(upstream: string, signal?: AbortSignal): Promise<Items<Node>>
  accelerators(upstream: string, signal?: AbortSignal): Promise<Items<Accelerator>>
  setScheduling(upstream: string, node: string, cordon: boolean): Promise<void>
  deployments(upstream: string, signal?: AbortSignal): Promise<Deployment[]>
  instances(upstream: string, deployment: number, signal?: AbortSignal): Promise<{ deployment: Deployment; items: Instance[] }>
  logs(upstream: string, deployment: number, signal?: AbortSignal): Promise<{ events: Items<InferenceEvent>; items: Items<Log> }>
  models(upstream: string, signal?: AbortSignal): Promise<Items<InferenceModel>>
  templates(upstream: string, page: number, query: string, signal?: AbortSignal): Promise<Templates>
  evaluate(upstream: string, input: DeployInput): Promise<Estimate>
  deploy(upstream: string, input: DeployInput): Promise<{ deploymentId: number }>
  scale(upstream: string, deployment: number, replicas: number): Promise<void>
  retire(upstream: string, deployment: number, operation: 'stop' | 'delete'): Promise<void>
  publish(upstream: string, deployment: number): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.inferenceApi': InferenceApi
  }
}
