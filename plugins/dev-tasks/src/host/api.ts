/**
 * 宿主接口的处理函数：拿到请求，调核心库，回 JSON。不依赖 DSH，单测直接调。
 *
 * 仓库从哪来由调用方给（RepoSource）：插件里是 DSH 的工作区登记表，测试里是临时目录。
 * 错误一律回 { error: { code, message } }：TaskFileError 的短句原样给；别的错误只回一句「出了点问题」，
 * 细节交给 onUnexpected 记日志，不回给页面。
 */
import { TaskFileError } from '../core/taskfile.ts'
import { changeTask, createTask, describeRepo, getTask, listTasks, type TaskChange } from '../node/ops.ts'
import { openRepo, type RepoHandle } from '../node/repo.ts'
import { MAX_REQUEST_BYTES, type ApiError, type ReposResponse, type TaskResponse } from '../shared/protocol.ts'

/** 一个候选仓库：键、显示名、目录。 */
export interface RepoCandidate {
  key: string
  title: string
  dir: string
  /** 是不是 DSH 登记的工作区（false 表示来自插件配置 extraRepos）。 */
  isWorkspace?: boolean
}

/** 当前有哪些候选仓库。 */
export type RepoSource = () => RepoCandidate[]

/** 处理函数要的东西。 */
export interface ApiDeps {
  repos: RepoSource
  /** 页面没有记住署名时的缺省署名。 */
  defaultActor: string
  /** 意料之外的错误：记日志用。 */
  onUnexpected: (where: string, error: unknown) => void
  /** 测试用：固定今天。 */
  now?: () => Date
}

/** 回一段 JSON，不缓存。 */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}

const STATUS_OF: Record<TaskFileError['code'], number> = {
  'invalid-input': 400, malformed: 422, 'not-found': 404, conflict: 409, exists: 409, unsupported: 422, io: 500,
}

/** 错误转成响应。 */
function fail(error: unknown, deps: ApiDeps, where: string): Response {
  if (error instanceof TaskFileError) {
    const body: ApiError = { error: { code: error.code, message: error.message } }
    return json(body, Object.hasOwn(STATUS_OF, error.code) ? STATUS_OF[error.code] : 400)
  }
  deps.onUnexpected(where, error)
  const body: ApiError = { error: { code: 'internal', message: '出了点问题，请稍后再试' } }
  return json(body, 500)
}

/**
 * 边读边数字节，超过上限马上停、不再往下读（不先把整个请求体读进内存）。
 * @param request 请求。
 * @param limit 最多多少字节。
 */
async function readLimited(request: Request, limit: number): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '')
  if (declared > limit) {
    void request.body?.cancel().catch(() => undefined)
    throw new TaskFileError('invalid-input', '请求体太大了')
  }
  if (request.body === null) return ''
  const reader = request.body.getReader()
  const buffer = new Uint8Array(limit)
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.byteLength > limit - total) {
        void reader.cancel().catch(() => undefined)
        throw new TaskFileError('invalid-input', '请求体太大了')
      }
      buffer.set(value, total)
      total += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, total))
  } catch {
    throw new TaskFileError('invalid-input', '请求体不是合法的 JSON')
  }
}

/** 读请求体：限大小，必须是 JSON 对象。 */
async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get('content-type') ?? ''
  const media = (type.split(';', 1)[0] ?? '').trim().toLowerCase()
  if (media !== 'application/json') throw new TaskFileError('invalid-input', '请求体要是 JSON')
  const text = await readLimited(request, MAX_REQUEST_BYTES)
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch {
    throw new TaskFileError('invalid-input', '请求体不是合法的 JSON')
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) throw new TaskFileError('invalid-input', '请求体要是一个对象')
  return payload as Record<string, unknown>
}

/** 按键找仓库并打开；找不到、没有任务目录都回短句。 */
async function resolveRepo(deps: ApiDeps, key: unknown): Promise<{ candidate: RepoCandidate; repo: RepoHandle }> {
  if (typeof key !== 'string' || key === '' || key.length > 200) throw new TaskFileError('invalid-input', '要指明是哪个仓库')
  const candidate = deps.repos().find(item => item.key === key)
  if (candidate === undefined) throw new TaskFileError('not-found', '没有这个工作区')
  const repo = await openRepo(candidate.dir)
  if (repo === undefined) throw new TaskFileError('not-found', '这个工作区里没有任务目录（pm/tasks）')
  return { candidate, repo }
}

/** 改动的请求体 → 核心库的改动；类型在核心库里校验。 */
function toChange(value: unknown): TaskChange {
  if (typeof value !== 'object' || value === null) throw new TaskFileError('invalid-input', '要说明改什么')
  const raw = value as Record<string, unknown>
  switch (raw.kind) {
    case 'status': return { kind: 'status', status: raw.status, note: raw.note }
    case 'claim': return { kind: 'claim', owner: raw.owner, note: raw.note }
    case 'log': return { kind: 'log', note: raw.note }
    case 'acceptance': return { kind: 'acceptance', index: raw.index, checked: raw.checked, note: raw.note }
    default: throw new TaskFileError('invalid-input', '不认识的改动')
  }
}

/** 五个接口的处理函数。 */
export function createApi(deps: ApiDeps): {
  repos: () => Promise<Response>
  list: (request: Request) => Promise<Response>
  task: (request: Request) => Promise<Response>
  change: (request: Request) => Promise<Response>
  create: (request: Request) => Promise<Response>
} {
  const now = (): Date | undefined => deps.now?.()
  return {
    repos: async () => {
      try {
        const repos = []
        for (const candidate of deps.repos()) {
          let repo: RepoHandle | undefined
          try {
            repo = await openRepo(candidate.dir)
          } catch {
            // 任务目录是指向别处的链接等：当作没有任务目录。
            repo = undefined
          }
          repos.push(describeRepo(candidate.key, candidate.title, repo, candidate.isWorkspace))
        }
        const body: ReposResponse = { repos, defaultActor: deps.defaultActor }
        return json(body)
      } catch (error) {
        return fail(error, deps, 'repos')
      }
    },
    list: async (request) => {
      try {
        const body = await readBody(request)
        const { candidate, repo } = await resolveRepo(deps, body.repo)
        return json(await listTasks(describeRepo(candidate.key, candidate.title, repo, candidate.isWorkspace), repo))
      } catch (error) {
        return fail(error, deps, 'list')
      }
    },
    task: async (request) => {
      try {
        const body = await readBody(request)
        const { repo } = await resolveRepo(deps, body.repo)
        const { path, ...task } = await getTask(repo, body.id)
        const out: TaskResponse = { task, path }
        return json(out)
      } catch (error) {
        return fail(error, deps, 'task')
      }
    },
    change: async (request) => {
      try {
        const body = await readBody(request)
        const { repo } = await resolveRepo(deps, body.repo)
        const { path, ...task } = await changeTask(repo, body.id, toChange(body.change), body.by, body.revision, now())
        const out: TaskResponse = { task, path }
        return json(out)
      } catch (error) {
        return fail(error, deps, 'change')
      }
    },
    create: async (request) => {
      try {
        const body = await readBody(request)
        const { repo } = await resolveRepo(deps, body.repo)
        const { path, ...task } = await createTask(repo, body.task, body.by, now())
        const out: TaskResponse = { task, path }
        return json(out, 201)
      } catch (error) {
        return fail(error, deps, 'create')
      }
    },
  }
}
