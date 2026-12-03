/**
 * 看板的整理：筛选、分列、排序、已完成只留最近几个，以及筛选项从哪来。纯函数，单测直接调。
 */
import { STATUSES, type TaskStatus } from '../core/dialect.ts'
import { compareForBoard, filterTasks, type TaskFilter, type TaskSummary } from '../core/model.ts'

/** 看板上五列的先后：待办、进行中、评审中、阻塞、已完成。 */
export const COLUMN_ORDER: readonly TaskStatus[] = ['todo', 'doing', 'review', 'blocked', 'done']

/** 一列。 */
export interface BoardColumn {
  status: TaskStatus
  /** 这一列显示的卡片。 */
  cards: TaskSummary[]
  /** 这一列一共有多少个（筛选以后，截断以前）。 */
  total: number
}

/**
 * 分成五列。已完成的按更新日期新的在前，只留最近 doneLimit 个；其余各列按优先级、更新日期、编号排。
 * 状态不在五种之内的任务不会出现（列表里已经被宿主挡掉了）。
 * @param tasks 筛选以后的任务。
 * @param doneLimit 已完成最多显示几个。
 */
export function toColumns(tasks: readonly TaskSummary[], doneLimit: number): BoardColumn[] {
  return COLUMN_ORDER.map((status) => {
    const all = tasks.filter(task => task.status === status)
    const sorted = status === 'done'
      ? [...all].sort((a, b) => (a.updated !== b.updated ? (a.updated > b.updated ? -1 : 1) : a.id < b.id ? 1 : -1))
      : [...all].sort(compareForBoard)
    return { status, cards: status === 'done' ? sorted.slice(0, doneLimit) : sorted, total: all.length }
  })
}

/** 页面上的筛选状态：领域、优先级、认领人用下拉，「全部」是 undefined。 */
export interface BoardFilters {
  query: string
  area?: string
  priority?: string
  /** 认领人；UNCLAIMED 表示没人认领。 */
  owner?: string
}

/** 认领人筛选里「没人认领」那一项的值。 */
export const UNCLAIMED = '__unclaimed__'

/**
 * 页面上的筛选 → 核心库的筛选条件。
 * @param filters 页面的筛选。
 */
export function toTaskFilter(filters: BoardFilters): TaskFilter {
  return {
    query: filters.query,
    ...(filters.area === undefined ? {} : { area: filters.area }),
    ...(filters.priority === undefined ? {} : { priority: filters.priority }),
    ...(filters.owner === undefined ? {} : { owner: filters.owner === UNCLAIMED ? '' : filters.owner }),
  }
}

/**
 * 筛完分列。
 * @param tasks 全部任务。
 * @param filters 页面的筛选。
 * @param doneLimit 已完成最多显示几个。
 */
export function buildBoard(tasks: readonly TaskSummary[], filters: BoardFilters, doneLimit: number): { columns: BoardColumn[]; shown: number } {
  const filtered = filterTasks(tasks, toTaskFilter(filters))
  return { columns: toColumns(filtered, doneLimit), shown: filtered.length }
}

/**
 * 筛选项：任务里出现过的领域、认领人（排好序）。
 * @param tasks 全部任务。
 */
export function filterOptions(tasks: readonly TaskSummary[]): { areas: string[]; owners: string[] } {
  const areas = [...new Set(tasks.map(task => task.area))].sort()
  const owners = [...new Set(tasks.map(task => task.owner).filter(owner => owner !== ''))].sort((a, b) => a.localeCompare(b))
  return { areas, owners }
}

/** 有没有设了任何筛选。 */
export function hasFilters(filters: BoardFilters): boolean {
  return filters.query.trim() !== '' || filters.area !== undefined || filters.priority !== undefined || filters.owner !== undefined
}

/**
 * 把「逗号或空白隔开」的一串拆成数组，去掉空项。
 * @param text 输入框里的字。
 */
export function splitList(text: string): string[] {
  return text.split(/[\s,，、]+/).map(item => item.trim()).filter(item => item !== '')
}

/**
 * 多行文字拆成验收条目：一行一条，去掉开头的「- [ ]」「-」这类记号和空行。
 * @param text 多行输入框里的字。
 */
export function splitAcceptance(text: string): string[] {
  return text.split(/\r?\n/).map(line => line.replace(/^\s*(?:-\s*)?(?:\[[ xX]\]\s*)?/, '').trim()).filter(line => line !== '')
}

/** 状态是不是五种之一。 */
export function isStatus(value: string): value is TaskStatus {
  return (STATUSES as readonly string[]).includes(value)
}
