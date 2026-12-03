/**
 * 两个仓库任务看板的「方言」：编号格式、各字段的取值、新建时怎么取号。
 *
 * 匠心照本仓库的 tools/pm.py，Kun 照 Kun 仓库的 scripts/pm.py。两份脚本的格式和命令一样，
 * 差别在编号、stage、wave、area、type 的取值上（见 pm/README.md 的「和 Kun 的看板」）。
 * 这里的表要跟着那两份脚本改；改了脚本里的取值而忘了改这里，新建任务时会被这里拦下或放过，
 * 写出来的文件再由各自仓库的 validate 把关。
 *
 * 这个文件不依赖 Node，浏览器一半也用（显示领域的名字、新建表单的选项）。
 */

/** 五种状态，两边一样。 */
export const STATUSES = ['todo', 'doing', 'review', 'done', 'blocked'] as const
export type TaskStatus = (typeof STATUSES)[number]

/** 三档优先级，两边一样。 */
export const PRIORITIES = ['P0', 'P1', 'P2'] as const
export type TaskPriority = (typeof PRIORITIES)[number]

/** 方言的名字。generic：认得出任务目录、认不出是哪一边的仓库，只读加有限的改动，不能新建。 */
export type DialectName = 'jiangxin' | 'kun' | 'generic'

/** 一种方言。 */
export interface Dialect {
  readonly name: DialectName
  /** 仓库里看板脚本的位置，提示给人看。 */
  readonly script: string
  /** 合法编号的完整格式。 */
  readonly idPattern: RegExp
  /** stage 的取值与名字。 */
  readonly stages: Readonly<Record<string, string>>
  /** area 的取值与名字。 */
  readonly areas: Readonly<Record<string, string>>
  /** type 的取值。 */
  readonly types: readonly string[]
  /** wave 的取值与名字；Kun 只有范围，没有名字。 */
  readonly waves: Readonly<Record<number, string>>
  /** 新建时 wave 缺省取什么；undefined 表示必须给（匠心）。 */
  readonly defaultWave: number | undefined
  /** 能不能新建任务。 */
  readonly canCreate: boolean
  /** refs 里可以写的钉住提交的文件地址（校验不查存在），照各自 pm.py 的 PINNED_REF。 */
  readonly pinnedRef: RegExp | undefined
  /**
   * 按领域（Kun 还按阶段）取下一个编号，规则与各自的 pm.py add 一致：同组里最大的序号加一，没有就从 001 起。
   * @param existing 目录里已有的编号。
   * @param stage 阶段。
   * @param area 领域。
   */
  nextId(existing: readonly string[], stage: string, area: string): string
  /**
   * 各自 validate 额外拦的写法（匠心：本机路径、像裁定编号的写法）。返回违反的那段文字，没有就是 undefined。
   * Kun 的 validate 另有一条禁用词检查，词表不搬进本仓库，由 Kun 自己的 validate 把关。
   */
  forbidden(text: string): string | undefined
}

/** 匠心的本机路径与像裁定编号的写法，照 tools/pm.py 的 LOCAL_PATH、RULING_NO。 */
const LOCAL_PATH = /\/Users\/[^/\s]+\/|\b[A-Za-z]:\\Users\\/
const RULING_NO = /(?<![A-Za-z0-9])P[1-9]\d{1,2}(?![A-Za-z0-9])/

/**
 * 同组里最大的序号加一，三位，不足补零。
 * @param existing 已有的编号。
 * @param prefix 组的前缀，比如 `JX-PKG-`、`S1-RT-`。
 */
function nextInGroup(existing: readonly string[], prefix: string): string {
  let max = 0
  for (const id of existing) {
    if (!id.startsWith(prefix)) continue
    const rest = id.slice(prefix.length)
    if (/^\d{3}$/.test(rest)) max = Math.max(max, Number(rest))
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`
}

/** 匠心：tools/pm.py。 */
export const JIANGXIN: Dialect = {
  name: 'jiangxin',
  script: 'tools/pm.py',
  idPattern: /^JX-([A-Z]+)-(\d{3})$/,
  stages: {
    M0: '迁移收口', M1: '能问能查', M2: '能办事', M3: '一句话做应用', M4: '给 Agent 加组件',
    M5: '应用互通与市场', M6: '历史系统', M7: '协同与人审', M8: '端与三级', MX: '不挂里程碑',
  },
  areas: {
    DSK: '桌面端', WEB: 'Web 端与工作区服务', ADM: '管理端与认证页', PKG: '插件与共享库',
    DIST: '发行目录与 DSH 升级', SBX: '沙箱', DEP: '部署清单与两套装配',
    BIZ: '业务组件与工业场景', DOCS: '文档、文档站与开发者入口', QA: 'CI、门禁与工程检查',
    PM: '任务看板与协作',
  },
  types: ['feature', 'fix', 'doc', 'infra', 'test'],
  waves: {
    0: '收拢', 1: '四件要写清楚的事', 2: 'Kun 的网站', 3: '模型服务的标准接口', 4: '权限统一',
    5: '两种形态、两个版本', 6: '管理端', 7: 'DSH 对接与升级', 8: '既有的三条线', 9: '界面包',
    10: '标准', 11: '工业',
  },
  defaultWave: undefined,
  canCreate: true,
  pinnedRef: /^https:\/\/github\.com\/CavaiLAB\/jiangxin\/blob\/[0-9a-f]{40}\/[^\s#]+(?:#\S*)?$/,
  nextId: (existing, _stage, area) => nextInGroup(existing, `JX-${area}-`),
  forbidden: (text) => {
    if (LOCAL_PATH.test(text)) return '本机路径'
    const hit = RULING_NO.exec(text)
    return hit === null ? undefined : hit[0]
  },
}

/** Kun：scripts/pm.py。 */
export const KUN: Dialect = {
  name: 'kun',
  script: 'scripts/pm.py',
  idPattern: /^(S[1-4])-([A-Z]+)-(\d{3})$/,
  stages: { S1: 'S1', S2: 'S2', S3: 'S3', S4: 'S4' },
  areas: {
    KUN: 'Kun 缺口修复', RT: '运行时 / CLI / 市场', TEN: '租户', IDP: '身份与连接器',
    AZ: '鉴权', DATA: '数据', FILE: '文件', CFG: '配置', GW: '网关', EVT: '事件',
    AUD: '审计与可观测', NTF: '消息通知', SCH: '调度与实时', ENT: '权益', YUE: '外壳与 yue',
    MGW: '模型网关', DEP: '部署物料', AGT: 'Agent 就绪', QA: '测试 / TCK / 门禁',
    DEC: '待拍板决策', PM: '流程与协作', DOCS: '文档站与组件文档',
    META: '元数据', FORM: '表单', LIST: '列表', WF: '流程', PRINT: '打印', MKT: '市场',
    BILL: '计费', PORTAL: '门户', AGENT: 'Agent 平台',
  },
  types: ['feature', 'fix', 'decision', 'doc', 'infra', 'test'],
  waves: { 0: '0', 1: '1', 2: '2', 3: '3', 4: '4' },
  defaultWave: 1,
  canCreate: true,
  pinnedRef: /^https:\/\/github\.com\/CavaiLAB\/kun\/blob\/[0-9a-f]{40}\/[^\s#]+(?:#\S*)?$/,
  nextId: (existing, stage, area) => nextInGroup(existing, `${stage}-${area}-`),
  forbidden: () => undefined,
}

/** 认不出是哪一边的仓库：编号只要求「字母数字段-…-三位序号」，字段取值不查，不能新建。 */
export const GENERIC: Dialect = {
  name: 'generic',
  script: '',
  idPattern: /^[A-Z][A-Z0-9]{0,7}-[A-Z]{1,8}-\d{3}$/,
  stages: {},
  areas: {},
  types: [],
  waves: {},
  defaultWave: undefined,
  canCreate: false,
  pinnedRef: undefined,
  nextId: () => { throw new Error('generic dialect cannot create tasks') },
  forbidden: () => undefined,
}

/**
 * 按键查表，只认表自己的键：任务文件里的值可能是 constructor、toString 这类原型上的名字，
 * 直接 `table[key]` 会取到函数。
 * @param table 查的表。
 * @param key 键，来自任务文件或请求。
 */
export function lookup<T>(table: Readonly<Record<string | number, T>> | undefined, key: string | number): T | undefined {
  return table !== undefined && Object.hasOwn(table, key) ? table[key] : undefined
}

/** 按名字取方言。 */
export function dialectByName(name: DialectName): Dialect {
  return name === 'jiangxin' ? JIANGXIN : name === 'kun' ? KUN : GENERIC
}

/**
 * 编号在格式上能不能当文件名用：只有大写字母、数字和短横线，限长。比方言的格式宽，先挡住路径字符。
 * @param id 编号。
 */
export function isSafeTaskId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Z][A-Z0-9]{0,7}-[A-Z]{1,8}-\d{3}$/.test(id)
}
