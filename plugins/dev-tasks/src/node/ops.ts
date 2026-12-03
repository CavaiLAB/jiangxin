/**
 * 任务的几种操作：列出、读取、改状态、认领、写进度、勾验收、新建。宿主一半的路由和连接器的工具都调这里。
 * 入参在这里统一校验，调用方只管把请求里的值原样交进来。
 */
import { GENERIC, isSafeTaskId } from '../core/dialect.ts'
import { toDetail, toSummary, type RepoInfo, type TaskDetail, type TaskList } from '../core/model.ts'
import {
  TaskFileError, applyAcceptance, applySet, checkActor, checkNewTask, checkStatus, parseTask, renderNewTask, taskProblem,
} from '../core/taskfile.ts'
import { createTaskText, listTaskIds, readAllTaskTexts, readTaskText, refExists, updateTaskText, type RepoHandle } from './repo.ts'

/** 仓库的描述。 */
export function describeRepo(key: string, title: string, repo: RepoHandle | undefined, isWorkspace?: boolean): RepoInfo {
  const ws = isWorkspace === undefined ? {} : { isWorkspace }
  if (repo === undefined) return { key, title, hasTasks: false, ...ws }
  return { key, title, hasTasks: true, dialect: repo.dialect.name, canCreate: repo.dialect.canCreate, ...ws }
}

/**
 * 列出全部任务。读不了的、编号或必填字段不对的文件记进 problems，不进列表。
 * @param info 仓库的描述。
 * @param repo 打开的仓库。
 */
export async function listTasks(info: RepoInfo, repo: RepoHandle): Promise<TaskList> {
  const { items, problems } = await readAllTaskTexts(repo)
  const tasks = []
  for (const item of items) {
    try {
      const parsed = parseTask(item.text)
      const problem = taskProblem(parsed, item.id, repo.dialect === GENERIC ? GENERIC : repo.dialect)
      if (problem !== undefined) {
        problems.push({ file: `${item.id}.md`, message: problem })
        continue
      }
      tasks.push(toSummary(parsed))
    } catch (error) {
      problems.push({ file: `${item.id}.md`, message: error instanceof TaskFileError ? error.message : '读不了' })
    }
  }
  return { repo: info, tasks, problems }
}

/** 校验编号：格式安全，并且符合这个仓库的方言。 */
function checkId(repo: RepoHandle, id: unknown): string {
  if (!isSafeTaskId(id) || !repo.dialect.idPattern.test(id)) throw new TaskFileError('invalid-input', '任务编号格式不对')
  return id
}

/** 校验版本串（可选）。 */
function checkRevision(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !/^[0-9a-f]{16}$/.test(value)) throw new TaskFileError('invalid-input', '版本串格式不对')
  return value
}

/**
 * 读一个任务的详情。
 * @param repo 打开的仓库。
 * @param id 任务编号。
 */
export async function getTask(repo: RepoHandle, id: unknown): Promise<TaskDetail & { path: string }> {
  const text = await readTaskText(repo, checkId(repo, id))
  const parsed = parseTask(text.text)
  const problem = taskProblem(parsed, text.id, repo.dialect)
  if (problem !== undefined) throw new TaskFileError('malformed', problem)
  return { ...toDetail(parsed, text.revision), path: text.path }
}

/** 改动的请求：哪一种、带什么。 */
export type TaskChange =
  | { kind: 'status'; status: unknown; note?: unknown }
  | { kind: 'claim'; owner?: unknown; note?: unknown }
  | { kind: 'log'; note: unknown }
  | { kind: 'acceptance'; index: unknown; checked: unknown; note?: unknown }

/**
 * 改一个任务，写回以后返回新的详情。
 * @param repo 打开的仓库。
 * @param id 任务编号。
 * @param change 改什么。
 * @param by 署名。
 * @param revision 页面看到的版本（可选）；对不上回 conflict。
 * @param now 测试用：固定今天。
 */
export async function changeTask(
  repo: RepoHandle, id: unknown, change: TaskChange, by: unknown, revision?: unknown, now?: Date,
): Promise<TaskDetail & { path: string }> {
  const taskId = checkId(repo, id)
  const actor = checkActor(by)
  const expected = checkRevision(revision)
  const note = (value: unknown): string | undefined => (value === undefined || value === '' ? undefined : value as string)
  let edit: (text: string) => string
  switch (change.kind) {
    case 'status': {
      const status = checkStatus(change.status)
      edit = text => applySet(text, repo.dialect, { status }, { by: actor, note: note(change.note), now })
      break
    }
    case 'claim': {
      // 不给 owner 就是自己认领；给空串是放弃认领。
      const owner = change.owner === undefined ? actor : change.owner === '' ? '' : checkActor(change.owner)
      const defaultNote = owner === '' ? '放弃认领' : owner === actor ? '认领' : `转给 ${owner}`
      edit = text => applySet(text, repo.dialect, { owner }, { by: actor, note: note(change.note) ?? defaultNote, now })
      break
    }
    case 'log': {
      if (change.note === undefined || change.note === '') throw new TaskFileError('invalid-input', '进度不能是空的')
      edit = text => applySet(text, repo.dialect, {}, { by: actor, note: change.note as string, now })
      break
    }
    case 'acceptance': {
      if (typeof change.index !== 'number') throw new TaskFileError('invalid-input', '验收的序号要是整数')
      if (typeof change.checked !== 'boolean') throw new TaskFileError('invalid-input', '要说明是勾上还是取消')
      const index = change.index
      const checked = change.checked
      edit = text => applyAcceptance(text, repo.dialect, index, checked, { by: actor, note: note(change.note), now })
      break
    }
    default:
      throw new TaskFileError('invalid-input', '不认识的改动')
  }
  const written = await updateTaskText(repo, taskId, (text) => {
    const problem = taskProblem(parseTask(text), taskId, repo.dialect)
    if (problem !== undefined) throw new TaskFileError('malformed', problem)
    return edit(text)
  }, expected)
  const parsed = parseTask(written.text)
  return { ...toDetail(parsed, written.revision), path: written.path }
}

/**
 * 新建一个任务：照 pm.py add 取号（同组最大序号加一），编号被别人抢先占了就往后再取，最多试几次。
 * 依赖必须是这个仓库里已有的任务，refs 必须指向仓库里存在的文件或钉住提交的地址（照 pm.py validate）。
 * @param repo 打开的仓库。
 * @param input 入参。
 * @param by 署名。
 * @param now 测试用：固定今天。
 */
export async function createTask(
  repo: RepoHandle, input: unknown, by: unknown, now?: Date,
): Promise<TaskDetail & { path: string }> {
  const actor = checkActor(by)
  const badActor = repo.dialect.forbidden(actor)
  if (badActor !== undefined) throw new TaskFileError('invalid-input', `署名里不能有${badActor}`)
  const task = checkNewTask(input, repo.dialect)
  const { all, readable } = await listTaskIds(repo)
  const existing = new Set(readable)
  for (const dep of task.depends) {
    if (!existing.has(dep)) throw new TaskFileError('invalid-input', `依赖的任务不存在：${dep}`)
  }
  for (const ref of task.refs) {
    if (repo.dialect.pinnedRef?.test(ref) === true) continue
    if (/^[a-z]+:/i.test(ref) || !(await refExists(repo, ref))) throw new TaskFileError('invalid-input', `对应文档在仓库里找不到：${ref.split('#')[0] ?? ref}`)
  }
  const taken = [...all]
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = repo.dialect.nextId(taken, task.stage, task.area)
    try {
      const written = await createTaskText(repo, id, renderNewTask(id, task, actor, now))
      return { ...toDetail(parseTask(written.text), written.revision), path: written.path }
    } catch (error) {
      if (error instanceof TaskFileError && error.code === 'exists') {
        taken.push(id)
        continue
      }
      throw error
    }
  }
  throw new TaskFileError('conflict', '编号一直被别处占用，请稍后再试')
}
