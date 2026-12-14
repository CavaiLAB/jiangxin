import type {} from '@deepseek-ai/cordis'

export type Permission = 'compute:read' | 'compute:manage' | 'deployment:read' | 'deployment:write' | 'deployment:retire' | 'deployment:logs' | 'usage:read' | 'model:write' | 'model-file:read' | 'model-file:write' | 'trace:read' | 'limit:read' | 'limit:write'
export const permissionName = (permission: Permission) => 'kun.model-gateway:' + permission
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
  hostname?: string | null; gpu_vendor?: string | null; gpu_driver?: string | null; nvidia_driver?: string | null
  framework?: string | null; framework_version?: string | null; gpu_count?: number | null; labels?: Record<string, string> | null
}
export interface Accelerator {
  uuid: string; index: number; name: string; node_uuid: string; node_name: string; schedulable: boolean
  vendor?: string
  available_bytes?: number; allocated_bytes?: number; foreign_bytes?: number; memory_total_bytes?: number
  load?: { memory_used_bytes?: number | null; utilization_pct?: number | null; temperature_c?: number | null; power_watts?: number | null; power_limit_watts?: number | null } | null
  health_status?: string | null; allocation_state?: string | null; power_limit_watts?: number | null
}
export interface Deployment {
  id: number; name: string; servedName: string; state: string; desiredReplicas: number; readyReplicas: number; health: string
  modelName?: string | null; engine?: string | null; image?: string | null; nodeNames?: string[] | null
  gpusPerReplica?: number | null; vramLimitBytes?: number | null; placementStrategy?: string | null; createdAt?: string | null
}
export interface Instance {
  uuid: string; node_uuid: string; state: string; gpu_indexes?: number[] | null; replica?: number | { index?: number } | null
  node_name?: string | null; container_id?: string | null; vram_limit_bytes?: number | null; started_at?: string | null; restart_count?: number | null
}
export interface DeployInput {
  name: string; servedName: string; modelId: number; templateId: number; templateSource: string; templateSpec: string
  engine: string; nodeId: string; gpuIndexes: number[]; replicas: number
  vramLimitMiB?: number
}
export interface InferenceModel {
  id: number; name: string; source_id?: string | null; source?: string | null; weight_gib?: number | null
  context_length?: number | null; input_modalities?: string[] | null; presence?: Record<string, unknown> | null
}
export interface TemplateSpec { name: string; source: string; engine: string }
export interface Template { id: number; modelId: string; label: string; specs: TemplateSpec[] }
export interface Templates extends Items<Template> { total: number; page: number; pageSize: number }
export interface MemoryBreakdown {
  weight_bytes?: number; kv_pool_bytes?: number; kv_total_bytes?: number; reserve_bytes?: number
  per_gpu_bytes?: number; capacity_bytes?: number; total_bytes?: number
}
export interface Estimate {
  ok: boolean; model_weight_bytes?: number | null; memory?: MemoryBreakdown | null; vram?: MemoryBreakdown | null
  gpu_memory?: MemoryBreakdown | null; breakdown?: MemoryBreakdown | null; capacity_bytes?: number | null
  errors?: { code?: string; field?: string }[] | null
}
export interface Overview { nodes: Items<Node>; accelerators: Items<Accelerator>; deployments: Deployment[] }
export interface Series { labels?: Record<string, string>; points?: ([number, number | null] | { value?: number; ts_ms?: number })[] }
export interface Distribution { x: number; y: number; n: number }
export interface Metrics {
  monitor: { stale?: boolean; as_of?: number; signals?: { key: string; collected?: boolean; value?: number | null; denominator?: number | null }[]; cluster_tokens?: { input?: number; output?: number; requests?: number } }
  distribution: { input_output?: Distribution[]; uncached_ttft?: Distribution[] }
  running: Items<Series>; kv: Items<Series>; gpuUtilization: Items<Series>; gpuMemory: Items<Series>; latency: Items<Series>
}
export type UsageGroup = 'workspace' | 'member' | 'model'
export interface UsageRow { id: string; requests: number; inputTokens: number; outputTokens: number; credits?: number | null }
export interface ComparedUsage { servedName: string; kun: { requests: number; inputTokens: number; outputTokens: number }; gpuWorks: { requests: number; inputTokens: number; outputTokens: number } }
export interface Log { id?: number | string; ts?: number | string; ts_ms?: number; time_ms?: number; instance_uuid?: string; level?: string; line?: string; text?: string; message?: string }
export interface InferenceEvent { id?: number | string; code?: string; at_ms?: number; created_at?: string; message?: string }

export interface FileRecord {
  model: InferenceModel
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
  occupants: { instance_uuid: string; deployment_id: number; deployment_name: string; state: string; limit_bytes?: number | null }[]
  externalProcesses: { pid: number; name: string; memory_bytes?: number }[]
}
export interface UsageReceipt { id: string; at: string; upstreamId: string; servedName: string; requestId?: string | null; inputTokens?: number | null; outputTokens?: number | null }
export interface RequestTrace {
  receipt: UsageReceipt
  requests: { id: string; trace_id?: string; ttft_ms?: number | null; tpot_ms?: number | null; engine_queue_ms?: number | null; engine_prefill_ms?: number | null; engine_decode_ms?: number | null; received_ms?: number | null; end_ms?: number | null; outcome?: string; status?: number; prompt_tokens?: number; completion_tokens?: number }[]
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
