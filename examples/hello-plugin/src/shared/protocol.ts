/**
 * 宿主一半和浏览器一半之间的约定：接口地址、数据长什么样、文字的长度上限。
 * 两边都从这里取，所以这个文件只放类型和常量，不引用 DSH 的任何包。
 */

/**
 * 接口地址。DSH 要求插件的接口放在 /api 下面，按路径精确匹配。
 * 浏览器这边按相对于当前页面的地址去请求（见 client/index.tsx 的 apiUrl）。
 */
export const API = {
  /** GET：列出交接记录，返回 HandoverList。POST：新增一条，请求体是 NewHandover，返回新的那条 Handover。 */
  handovers: '/api/jx-hello-plugin/handovers',
} as const

/** 班次。界面上显示的名字在 client/locales.ts 里（shift.morning 等）。 */
export const SHIFTS = ['morning', 'middle', 'night'] as const

/** 班次。 */
export type Shift = (typeof SHIFTS)[number]

/** 新增一条交接记录时，浏览器发给宿主的内容。 */
export interface NewHandover {
  /** 哪个班交出来的。 */
  shift: Shift
  /** 交班的人。 */
  handoverBy: string
  /** 交接事项。 */
  content: string
}

/** 一条交接记录。 */
export interface Handover extends NewHandover {
  /** 记录的编号，宿主生成。 */
  id: string
  /** 记录时间，ISO 格式，宿主生成。 */
  createdAt: string
}

/** GET 的返回：最新的在前。 */
export interface HandoverList {
  items: Handover[]
}

/** 文字的长度上限。两边一起用：界面上限制输入，宿主收到以后再查一遍。 */
export const LIMIT = { handoverBy: 20, content: 200 } as const

/** 接口出错时的返回（HTTP 400）。 */
export interface ApiError {
  error: {
    /** 错误码，见 ERROR_CODE。 */
    code: string
    /** 出了什么错，一句话。 */
    message: string
  }
}

/** 错误码。 */
export const ERROR_CODE = {
  /** 请求体不对：不是 JSON、缺字段、太长。 */
  invalidInput: 'jx-hello-plugin/invalid-input',
} as const
