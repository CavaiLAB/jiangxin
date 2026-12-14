// 跨窗口的 DOMException 不一定通过 instanceof，代理也可能把取消原因包装在 cause 中。
// 仅认请求信号或明确的取消类型，不吞掉真实的超时、断网和权限错误。
export function isRequestAborted(error: unknown, signal?: AbortSignal | null): boolean {
  if (signal?.aborted) return true
  for (let depth = 0; depth < 4 && error && typeof error === 'object'; depth++) {
    if ('name' in error && error.name === 'AbortError') return true
    error = 'cause' in error ? error.cause : null
  }
  return false
}

/**
 * 平台同源请求错误：保留 HTTP 状态码、结构化错误码与服务端消息。
 */
export class JxRequestError extends Error {
  readonly status: number
  readonly code: string
  readonly pointer: string

  constructor(status: number, code: string, message: string, pointer = '') {
    super(message)
    this.name = 'JxRequestError'
    this.status = status
    this.code = code
    this.pointer = pointer
  }
}

/** 管理端网关请求错误：携带 HTTP 状态码与字段指针（如 #/approval、#/revision）。 */
export class RequestError extends JxRequestError {
  constructor(status: number, pointer = '', code?: string, readonly resetAt?: string) {
    super(status, code ?? (pointer || String(status)), String(status), pointer)
    this.name = 'RequestError'
  }
}

export interface JxRequestOptions {
  readonly method?: string
  readonly body?: unknown
  readonly signal?: AbortSignal
  readonly headers?: Readonly<Record<string, string>>
  /** 写操作是否自动附带网关防伪令牌。 */
  readonly csrf?: boolean
}

/**
 * 平台 HTTP 接口服务：页面插件只经此服务访问后端，屏蔽宿主差异（管理端走 Kun 网关，DSH 走工作区代理）。
 */
export interface JxApiService {
  request<T>(path: string, options?: JxRequestOptions): Promise<T>
  onAccessError(listener: (error: JxRequestError) => void): () => void
  notifyAccessError(error: unknown): void
}
