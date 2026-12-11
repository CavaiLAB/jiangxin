import type {} from '@deepseek-ai/cordis'

export type Permission = 'compute:read' | 'compute:manage' | 'deployment:read' | 'deployment:write' | 'deployment:retire' | 'deployment:logs' | 'usage:read' | 'model:write' | 'model-file:read' | 'model-file:write' | 'trace:read' | 'limit:read' | 'limit:write'
export const permissionName = (permission: Permission) => 'qian.model-gateway:' + permission
export interface InferenceAccess { permissions: string[]; upstreams: { id: string; label: string }[] }
export interface Items<T> { items: T[] }
export type CreditPeriod = 'day' | 'week' | 'month'
export interface LimitInput {
  actor: string; modelGroup: string; enabled: boolean | null; period: CreditPeriod | null
  credits: number | null; defaultMemberCredits: number | null; tokensPerMinute: number | null
}
export interface LimitRule extends LimitInput { scope: string }
export interface Node {
  uuid: string; name: string; state: string; scheduling: string; runtime_driver?: string
}
export interface Accelerator {
  uuid: string; index: number; name: string; node_uuid: string; node_name: string; schedulable: boolean
  vendor?: string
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
  vramLimitMiB?: number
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

export interface FileRecord {
  model: { id: number; name: string; source?: string; source_id?: string; weight_gib?: number }
  nodes: { node_uuid: string; node_name: string; state: string; size_bytes?: number; progress?: number }[]
}
export interface ModelDownload { provider: 'huggingface' | 'modelscope'; repository: string; name: string; nodeId: string }
export interface LocalModel { name: string; sourceId: string; nodeId: string; path: string }
export interface Scheduling {
  status: { placement_status?: { reason?: string; code?: string }; node_names?: string[] }
  candidates: { uuid?: string; name?: string; node_name?: string; status?: string; detail?: string; reason?: string; reason_code?: string }[]
}
export interface CardScheduling {
  accelerator: Accelerator
  occupants: { instance_uuid: string; deployment_id: number; deployment_name: string; state: string }[]
  externalProcesses: { pid: number; name: string; memory_bytes?: number }[]
}
export interface UsageReceipt { id: string; at: string; upstreamId: string; servedName: string; requestId?: string | null; inputTokens?: number | null; outputTokens?: number | null }
export interface RequestTrace {
  receipt: UsageReceipt
  requests: { id: string; trace_id?: string; ttft_ms?: number; tpot_ms?: number; engine_queue_ms?: number; received_ms?: number; end_ms?: number; outcome?: string }[]
}

export interface InferenceApi {
  fileNodes(upstream: string, signal?: AbortSignal): Promise<Items<Node>>
  files(upstream: string, signal?: AbortSignal): Promise<Items<Pick<FileRecord, 'model'>>>
  file(upstream: string, modelId: number, signal?: AbortSignal): Promise<FileRecord>
  download(upstream: string, input: ModelDownload): Promise<{ modelId: number }>
  register(upstream: string, input: LocalModel): Promise<{ modelId: number }>
  cardScheduling(upstream: string, gpu: string, signal?: AbortSignal): Promise<CardScheduling>
  deploymentScheduling(upstream: string, deployment: number, signal?: AbortSignal): Promise<Scheduling>
  receipts(upstream: string, day: string, signal?: AbortSignal): Promise<Items<UsageReceipt>>
  trace(receipt: string, signal?: AbortSignal): Promise<RequestTrace>
  access(signal?: AbortSignal): Promise<InferenceAccess>
  overview(upstream: string, signal?: AbortSignal): Promise<Overview>
  metrics(upstream: string, range: string, signal?: AbortSignal): Promise<Metrics>
  usage(group: UsageGroup, day: string, signal?: AbortSignal): Promise<Items<UsageRow>>
  limits(signal?: AbortSignal): Promise<Items<LimitRule>>
  saveLimit(scope: string, input: LimitInput): Promise<void>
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
