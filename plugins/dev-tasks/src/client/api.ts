/**
 * 浏览器一半调宿主接口的函数。失败不抛出去，转成一句能给人看的话（宿主写好的短句，或者网络上的错误）。
 */
import type { NewTask } from '../core/taskfile.ts'
import {
  API, type ApiError, type ChangeAction, type ReposResponse, type TaskList, type TaskResponse,
} from '../shared/protocol.ts'

/** 结果：成功带值，失败带说明和错误码。 */
export type Result<T> = { ok: true; value: T } | { ok: false; message: string; code?: string }

/** 页面用到的接口。 */
export interface TasksApi {
  repos(signal?: AbortSignal): Promise<Result<ReposResponse>>
  list(repo: string, signal?: AbortSignal): Promise<Result<TaskList>>
  task(repo: string, id: string, signal?: AbortSignal): Promise<Result<TaskResponse>>
  change(repo: string, id: string, by: string, revision: string | undefined, change: ChangeAction): Promise<Result<TaskResponse>>
  create(repo: string, by: string, task: NewTask): Promise<Result<TaskResponse>>
}

/** 宿主回的是不是约定的错误格式。 */
function isApiError(value: unknown): value is ApiError {
  const error = (value as ApiError | null | undefined)?.error
  return typeof error === 'object' && error !== null && typeof error.message === 'string'
}

/**
 * 做一个接口客户端。
 * @param url 接口路径 → 完整地址（相对当前页面拼）。
 * @param fetchImpl 发请求用的函数，测试时换掉。
 */
export function createTasksApi(url: (path: string) => string, fetchImpl: typeof fetch = fetch): TasksApi {
  async function call<T>(path: string, body: unknown, signal?: AbortSignal): Promise<Result<T>> {
    try {
      const response = await fetchImpl(url(path), {
        method: body === undefined ? 'GET' : 'POST',
        ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        // 登录凭据在同源的 Cookie 里，DSH 靠它认人。
        credentials: 'same-origin',
        ...(signal === undefined ? {} : { signal }),
      })
      const payload: unknown = await response.json().catch(() => undefined)
      if (!response.ok) {
        return isApiError(payload)
          ? { ok: false, message: payload.error.message, code: payload.error.code }
          : { ok: false, message: `HTTP ${response.status}` }
      }
      return { ok: true, value: payload as T }
    } catch (error) {
      if (signal?.aborted === true) return { ok: false, message: 'aborted', code: 'aborted' }
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }
  return {
    repos: signal => call<ReposResponse>(API.repos, undefined, signal),
    list: (repo, signal) => call<TaskList>(API.list, { repo }, signal),
    task: (repo, id, signal) => call<TaskResponse>(API.task, { repo, id }, signal),
    change: (repo, id, by, revision, change) => call<TaskResponse>(API.change, { repo, id, by, ...(revision === undefined ? {} : { revision }), change }),
    create: (repo, by, task) => call<TaskResponse>(API.create, { repo, by, task }),
  }
}
