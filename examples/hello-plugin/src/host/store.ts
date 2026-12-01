/**
 * 交接记录放在内存里。这是示例：DSH 一重启，记录就回到下面那三条。
 * 真的插件在这一层换成查企业自己的系统或数据库，接口那一层（src/index.ts）不用动。
 *
 * 这里都是普通函数，不依赖 DSH，方便单测（tests/store.test.ts）。
 */
import { randomUUID } from 'node:crypto'
import { LIMIT, SHIFTS, type Handover, type NewHandover, type Shift } from '../shared/protocol.ts'

/** 起始的三条示例记录，最新的在前。人名是占位的。 */
export const SAMPLE_HANDOVERS: readonly Handover[] = [
  {
    id: 'sample-3', shift: 'night', handoverBy: '王五', createdAt: '2026-11-30T23:40:00.000Z',
    content: '2 号空压机出口压力偏低，已报设备科，白班开机前先看一眼压力表。',
  },
  {
    id: 'sample-2', shift: 'middle', handoverBy: '李四', createdAt: '2026-11-30T15:50:00.000Z',
    content: '焊装线 3 号工位夹具换型完成，首件已送检，结果夜班会收到。',
  },
  {
    id: 'sample-1', shift: 'morning', handoverBy: '张三', createdAt: '2026-11-30T07:55:00.000Z',
    content: '总装输送线运行正常；冷却液剩约三分之一，中班记得补。',
  },
]

/** 请求体不对时抛这个错，接口那一层把它转成 HTTP 400。 */
export class InvalidHandoverError extends Error {
  override name = 'InvalidHandoverError'
}

/**
 * 校验浏览器发来的新记录。请求来自网络，不能相信类型声明，所以逐项检查。
 * @param payload 解析好的请求体。
 * @returns 去掉首尾空白以后的新记录。
 * @throws InvalidHandoverError 缺字段、班次不认识、文字是空的或太长时。
 */
export function parseNewHandover(payload: unknown): NewHandover {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new InvalidHandoverError('请求体要是一个对象')
  }
  const { shift, handoverBy, content } = payload as Record<string, unknown>
  if (!SHIFTS.includes(shift as Shift)) throw new InvalidHandoverError(`不认识的班次：${JSON.stringify(shift)}`)
  return {
    shift: shift as Shift,
    handoverBy: parseText(handoverBy, '交接人', LIMIT.handoverBy),
    content: parseText(content, '交接事项', LIMIT.content),
  }
}

/** 一段文字：去掉首尾空白以后不能是空的，也不能超过上限。 */
function parseText(value: unknown, label: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '') throw new InvalidHandoverError(`${label}不能是空的`)
  if (text.length > max) throw new InvalidHandoverError(`${label}最多 ${max} 个字`)
  return text
}

/**
 * 建一份内存里的记录。
 * @param options.maxItems 最多留多少条，多了丢掉最早的。
 * @param options.seed 起始的记录，最新的在前；缺省用 SAMPLE_HANDOVERS。
 * @param options.now 取当前时间，测试时可以固定。
 * @returns 列出与新增两个方法。
 */
export function createHandoverStore(options: { maxItems: number; seed?: readonly Handover[]; now?: () => Date }) {
  const now = options.now ?? (() => new Date())
  let items: Handover[] = (options.seed ?? SAMPLE_HANDOVERS).slice(0, options.maxItems)
  return {
    /** 全部记录，最新的在前。返回的是副本，调用方改了也不影响这里。 */
    list(): Handover[] {
      return items.map(item => ({ ...item }))
    },
    /** 新增一条，放在最前面；返回新的那条。 */
    add(input: NewHandover): Handover {
      const item: Handover = { ...input, id: randomUUID(), createdAt: now().toISOString() }
      items = [item, ...items].slice(0, options.maxItems)
      return { ...item }
    },
  }
}

/** createHandoverStore 返回的东西。 */
export type HandoverStore = ReturnType<typeof createHandoverStore>
