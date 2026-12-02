/**
 * 宿主一半和浏览器一半之间的约定：接口地址、请求和响应的样子。两边都从这里取，只放类型和常量。
 *
 * 走 DSH 的「精确路径 HTTP 路由」（宿主用 ctx.connection.fetch.register 注册）：地址在 /api 下，
 * 自带登录校验，只有实例的主人能访问。精确路径不带参数，所以每种操作一个地址，参数都放在 JSON 请求体里。
 * 浏览器用相对当前页面的地址去请求（去掉开头的斜杠）。
 */
import type { RepoInfo, TaskDetail, TaskList } from '../core/model.ts'
import type { NewTask } from '../core/taskfile.ts'

/** 接口地址。除了 repos 是 GET，其余都是 POST，请求体是 JSON。 */
export const API = {
  /** 能管任务的仓库（DSH 已知的工作区里有 pm/tasks 的那些），回 ReposResponse。 */
  repos: '/api/jx-dev-tasks/repos',
  /** 列出一个仓库的全部任务：ListRequest → TaskList。 */
  list: '/api/jx-dev-tasks/tasks',
  /** 读一个任务：TaskRequest → TaskResponse。 */
  task: '/api/jx-dev-tasks/task',
  /** 改一个任务：ChangeRequest → TaskResponse。 */
  change: '/api/jx-dev-tasks/change',
  /** 新建任务：CreateRequest → TaskResponse。 */
  create: '/api/jx-dev-tasks/create',
} as const

/** 仓库列表。 */
export interface ReposResponse {
  repos: RepoInfo[]
  /** 页面没有记住署名时用的缺省署名（插件配置里的 actor）；没配是空串，页面要请用户填。 */
  defaultActor: string
}

/** 指一个仓库。 */
export interface ListRequest {
  /** 仓库的键（工作区 id）。 */
  repo: string
}

/** 指一个任务。 */
export interface TaskRequest extends ListRequest {
  id: string
}

/** 一次改动。 */
export type ChangeAction =
  | { kind: 'status'; status: string; note?: string }
  | { kind: 'claim'; owner?: string; note?: string }
  | { kind: 'log'; note: string }
  | { kind: 'acceptance'; index: number; checked: boolean; note?: string }

/** 改一个任务。 */
export interface ChangeRequest extends TaskRequest {
  /** 署名。 */
  by: string
  /** 页面看到的版本；文件在别处被改过就不写，回 409。 */
  revision?: string
  change: ChangeAction
}

/** 新建任务。 */
export interface CreateRequest extends ListRequest {
  by: string
  task: NewTask
}

/** 一个任务的详情，外加文件在宿主上的绝对路径（「打开任务文件」用）。 */
export interface TaskResponse {
  task: TaskDetail
  path: string
}

export type { RepoInfo, TaskDetail, TaskList }

/** 接口报错时回的 JSON。 */
export interface ApiError {
  error: {
    /** 错误码：invalid-input、malformed、not-found、conflict、exists、unsupported、io、internal。 */
    code: string
    /** 能给人看的短句。 */
    message: string
  }
}

/** 一次请求的 JSON 最多多少字节。 */
export const MAX_REQUEST_BYTES = 64 * 1024
