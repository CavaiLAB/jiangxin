/**
 * 任务文件的读与改：纯函数，不碰文件系统，浏览器和 Node 都能用。
 *
 * 读法照 tools/pm.py 的 parse_task 与 _mini_yaml：文件以 `---\n` 开头，到下一行 `---` 为头部；
 * 头部按简易 YAML 读（标量、行内列表、块列表、行尾 ` #` 注释）。正文按 `## ` 标题分节。
 *
 * 改法照 pm.py 的 set：只换要改的那一行（`status: …`、`owner: "…"`、`updated: …`），
 * 其余字节原样保留；日志追加在「进度日志」一节的末尾。进度日志是最后一节时（两个仓库都是这样），
 * 结果和 pm.py 一字不差：去掉文件末尾的空行，再接一行 `- 日期 署名：内容` 和换行。
 * 勾验收只换方括号里的那一个字符。
 */
import { STATUSES, isSafeTaskId, type Dialect, type TaskStatus } from './dialect.ts'

/** 改不了、读不了时抛这个错。message 是能给人看的短句，不带文件内容和路径。 */
export class TaskFileError extends Error {
  override name = 'TaskFileError'
  /** 稳定的错误码，界面和连接器按它分情况。 */
  readonly code: TaskErrorCode
  /**
   * @param code 错误码。
   * @param message 能给人看的短句。
   */
  constructor(code: TaskErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/** 错误码。 */
export type TaskErrorCode =
  | 'invalid-input' | 'malformed' | 'not-found' | 'conflict' | 'exists' | 'unsupported' | 'io'

/** 头部字段的值：标量、整数或列表，和 _mini_yaml 读出来的一样。 */
export type FieldValue = string | number | FieldValue[]

/** 验收里的一条。 */
export interface AcceptanceItem {
  /** 在「验收」一节的勾选框里排第几（从 0 起），勾选时按它找。 */
  index: number
  text: string
  checked: boolean
  /** 缩进的层数（每两个空格算一层），显示用。 */
  depth: number
}

/** 进度日志里的一条。照 pm.py 的写法 `- 日期 署名：内容` 拆开，拆不开的整行放在 note 里。 */
export interface LogEntry {
  date: string
  actor: string
  note: string
}

/** 正文里的一节。 */
export interface Section {
  title: string
  /** 标题下面的原文，去掉两头的空行。 */
  text: string
}

/** 读出来的一个任务。 */
export interface ParsedTask {
  /** 头部字段，键名照原样。 */
  fields: Record<string, FieldValue>
  id: string
  title: string
  status: string
  stage: string
  area: string
  wave: number | string
  priority: string
  type: string
  owner: string
  estimate: string
  depends: string[]
  refs: string[]
  updated: string
  background: string
  acceptance: AcceptanceItem[]
  log: LogEntry[]
  /** 背景、验收、进度日志以外的节。 */
  otherSections: Section[]
}

/** 必填的头部字段，照 pm.py 的 REQUIRED。 */
export const REQUIRED_FIELDS = ['id', 'title', 'status', 'stage', 'area', 'wave', 'priority', 'type', 'owner',
  'estimate', 'depends', 'refs', 'updated'] as const

const SECTION_BACKGROUND = '背景'
const SECTION_ACCEPTANCE = '验收'
const SECTION_LOG = '进度日志'

/** 头部的位置：头部各行在全文里的起止（按字符下标）。 */
interface Layout {
  /** 头部正文（两条 --- 之间）的起点和终点。 */
  fmStart: number
  fmEnd: number
  /** 正文的起点。 */
  bodyStart: number
}

/** 找头部，规则同 pm.py 的 `^---\n(.*?)\n---\n?(.*)$`。 */
function layout(text: string): Layout {
  if (!text.startsWith('---\n')) throw new TaskFileError('malformed', '任务文件缺少头部')
  const close = text.indexOf('\n---', 3)
  // 头部可以是空的：`---\n---`。pm.py 的正则要求中间至少一个换行，这里一样。
  if (close < 0) throw new TaskFileError('malformed', '任务文件缺少头部')
  const after = close + 4
  const bodyStart = text[after] === '\n' ? after + 1 : after
  return { fmStart: 4, fmEnd: close, bodyStart }
}

/** _scalar：去掉成对的引号；整数读成数。 */
function scalar(raw: string): FieldValue {
  const v = raw.trim()
  if (v.length >= 2 && v[0] === v[v.length - 1] && (v[0] === '"' || v[0] === "'")) return v.slice(1, -1)
  if (/^-?\d+$/.test(v)) return Number(v)
  return v
}

/** _mini_yaml：足够读两个仓库的头部。 */
export function parseFrontMatter(fm: string): Record<string, FieldValue> {
  const data: Record<string, FieldValue> = {}
  let key: string | undefined
  for (const raw of fm.split('\n')) {
    const line = raw.trim().startsWith('#') ? '' : (raw.split(' #')[0] ?? '').trimEnd()
    if (line.trim() === '') continue
    const m = /^(\w[\w-]*):\s*(.*)$/.exec(line)
    if (m !== null) {
      key = m[1] as string
      const val = (m[2] as string).trim()
      if (val === '') data[key] = []
      else if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1).trim()
        data[key] = inner === '' ? [] : inner.split(/,\s*/).map(scalar)
      } else data[key] = scalar(val)
      continue
    }
    if (/^\s+-\s+/.test(line) && key !== undefined) {
      const current = data[key]
      const list = Array.isArray(current) ? current : []
      list.push(scalar(line.replace(/^\s+-\s+/, '')))
      data[key] = list
    }
  }
  return data
}

/** 正文按 `## ` 分节：每节的标题、内容在全文里的起止。 */
interface SectionSpan {
  title: string
  /** 标题行的起点。 */
  start: number
  /** 内容的起点（标题行之后）。 */
  contentStart: number
  /** 这一节的终点（下一个标题行的起点，或全文末尾）。 */
  end: number
}

function sectionSpans(text: string, bodyStart: number): SectionSpan[] {
  const spans: SectionSpan[] = []
  const re = /^## (.*)$/gm
  re.lastIndex = bodyStart
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index < bodyStart) continue
    const lineEnd = text.indexOf('\n', m.index)
    const contentStart = lineEnd < 0 ? text.length : lineEnd + 1
    const previous = spans[spans.length - 1]
    if (previous !== undefined) previous.end = m.index
    spans.push({ title: (m[1] as string).trim(), start: m.index, contentStart, end: text.length })
  }
  return spans
}

/** 节的标题完全等于给的名字（Kun 有「验收证据与边界」这类节，不能按前缀认）。 */
function findSection(spans: readonly SectionSpan[], title: string): SectionSpan | undefined {
  return spans.find(span => span.title === title)
}

const CHECKBOX = /^(\s*)-\s+\[( |x|X)\]\s+(.*)$/

/** 「验收」一节里的勾选框：每条在全文里方括号中那个字符的下标。 */
function acceptanceMarks(text: string, span: SectionSpan | undefined): { item: AcceptanceItem; mark: number }[] {
  if (span === undefined) return []
  const out: { item: AcceptanceItem; mark: number }[] = []
  let pos = span.contentStart
  while (pos < span.end) {
    const nl = text.indexOf('\n', pos)
    const lineEnd = nl < 0 || nl > span.end ? span.end : nl
    const line = text.slice(pos, lineEnd)
    const m = CHECKBOX.exec(line)
    if (m !== null) {
      const indent = (m[1] as string).length
      const mark = pos + line.indexOf('[') + 1
      out.push({
        item: { index: out.length, text: (m[3] as string).trim(), checked: m[2] !== ' ', depth: Math.floor(indent / 2) },
        mark,
      })
    }
    pos = lineEnd + 1
  }
  return out
}

function trimBlankLines(s: string): string {
  return s.replace(/^\s*\n/, '').replace(/\s+$/, '')
}

function asString(value: FieldValue | undefined): string {
  if (value === undefined) return ''
  if (Array.isArray(value)) return ''
  return String(value)
}

function asStringList(value: FieldValue | undefined): string[] {
  return Array.isArray(value) ? value.map(item => String(item)) : []
}

/**
 * 读一个任务文件。
 * @param text 文件全文。
 * @returns 头部字段和各节。
 * @throws TaskFileError 没有头部时。
 */
export function parseTask(text: string): ParsedTask {
  const at = layout(text)
  const fields = parseFrontMatter(text.slice(at.fmStart, at.fmEnd))
  const spans = sectionSpans(text, at.bodyStart)
  const content = (span: SectionSpan | undefined): string => span === undefined ? '' : trimBlankLines(text.slice(span.contentStart, span.end))
  const log: LogEntry[] = []
  for (const line of content(findSection(spans, SECTION_LOG)).split('\n')) {
    if (line.trim() === '') continue
    const m = /^- (\d{4}-\d{2}-\d{2}) ([^：\s]+)：(.*)$/.exec(line)
    if (m !== null) log.push({ date: m[1] as string, actor: m[2] as string, note: (m[3] as string).trim() })
    else log.push({ date: '', actor: '', note: line.replace(/^-\s*/, '').trim() })
  }
  const known = new Set([SECTION_BACKGROUND, SECTION_ACCEPTANCE, SECTION_LOG])
  const wave = fields.wave
  return {
    fields,
    id: asString(fields.id),
    title: asString(fields.title),
    status: asString(fields.status),
    stage: asString(fields.stage),
    area: asString(fields.area),
    wave: typeof wave === 'number' ? wave : asString(wave),
    priority: asString(fields.priority),
    type: asString(fields.type),
    owner: asString(fields.owner),
    estimate: asString(fields.estimate),
    depends: asStringList(fields.depends),
    refs: asStringList(fields.refs),
    updated: asString(fields.updated),
    background: content(findSection(spans, SECTION_BACKGROUND)),
    acceptance: acceptanceMarks(text, findSection(spans, SECTION_ACCEPTANCE)).map(entry => entry.item),
    log,
    otherSections: spans.filter(span => !known.has(span.title)).map(span => ({ title: span.title, text: content(span) })),
  }
}

// ---------------------------------------------------------------- 入参校验

/** 控制字符（含换行、DEL、C1、行分隔符）。 */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

/**
 * 署名，照 pm.py 的 require_actor：不空、不是 someone、没有空白和全角冒号。
 * 另外拦引号、反斜杠和控制字符：owner 写在双引号里，pm.py 不转义。
 * @param value 署名。
 * @returns 去掉两头空白的署名。
 */
export function checkActor(value: unknown): string {
  if (typeof value !== 'string') throw new TaskFileError('invalid-input', '署名要是文字')
  const actor = value.trim()
  if (actor === '' || actor === 'someone') throw new TaskFileError('invalid-input', '署名要写实际的人名或代理名，不能空着或写 someone')
  if (actor.length > 64) throw new TaskFileError('invalid-input', '署名太长了，最多 64 个字')
  if (/\s/.test(actor) || actor.includes('：') || /["\\]/.test(actor) || CONTROL.test(actor)) {
    throw new TaskFileError('invalid-input', '署名里不能有空白、全角冒号、引号或反斜杠')
  }
  return actor
}

/**
 * 一行文字：不空、不带换行和控制字符、限长。
 * @param value 文字。
 * @param label 叫什么，拼进错误里。
 * @param max 最长多少字。
 */
export function checkLine(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') throw new TaskFileError('invalid-input', `${label}要是文字`)
  const line = value.trim()
  if (line === '') throw new TaskFileError('invalid-input', `${label}不能是空的`)
  if (line.length > max) throw new TaskFileError('invalid-input', `${label}太长了，最多 ${max} 个字`)
  if (CONTROL.test(line)) throw new TaskFileError('invalid-input', `${label}只能是一行，不能带换行或控制字符`)
  return line
}

/** 状态。 */
export function checkStatus(value: unknown): TaskStatus {
  if (!STATUSES.includes(value as TaskStatus)) throw new TaskFileError('invalid-input', `状态只能是 ${STATUSES.join('、')} 之一`)
  return value as TaskStatus
}

/** 方言额外拦的写法。 */
function checkForbidden(dialect: Dialect, text: string, label: string): void {
  const hit = dialect.forbidden(text)
  if (hit !== undefined) throw new TaskFileError('invalid-input', `${label}里有这个仓库不让写的内容（${hit === '本机路径' ? hit : `像裁定编号的「${hit}」`}）`)
}

// ---------------------------------------------------------------- 改

/** 今天的日期，YYYY-MM-DD，按本机时区（pm.py 用 dt.date.today()）。 */
export function today(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * 换掉头部里某个字段的那一行。规则同 pm.py 的 `re.sub(r"^key: .*$", …, count=1, flags=re.M)`，
 * 只是范围限在头部里。
 */
function replaceField(text: string, key: string, line: string): string {
  const at = layout(text)
  const fm = text.slice(at.fmStart, at.fmEnd)
  const re = new RegExp(`^${key}: .*$`, 'm')
  const m = re.exec(fm)
  if (m === null) throw new TaskFileError('malformed', `任务文件的头部没有 ${key} 这一行`)
  const start = at.fmStart + m.index
  return text.slice(0, start) + line + text.slice(start + m[0].length)
}

/** 追加一行日志，位置见文件开头的说明。 */
function appendLogLine(text: string, line: string): string {
  const at = layout(text)
  const spans = sectionSpans(text, at.bodyStart)
  const log = findSection(spans, SECTION_LOG)
  if (log === undefined || log === spans[spans.length - 1]) {
    // 和 pm.py 一样：去掉末尾的换行，接一行。
    return `${text.replace(/\n+$/, '')}\n${line}\n`
  }
  // 进度日志后面还有别的节：接在这一节最后一行非空内容的后面。
  const head = text.slice(0, log.end).replace(/\n+$/, '')
  return `${head}\n${line}\n${text.slice(head.length).replace(/^\n/, '')}`
}

/** 一次改动的公共部分：署名、日志内容。 */
export interface EditOptions {
  by: string
  /** 写进日志的话；不给就用缺省的说法。 */
  note?: string
  /** 测试用：固定今天。 */
  now?: Date
}

/** pm.py set 的一次调用能做的事：改状态、改认领人，同步 updated，追加一条日志。 */
export interface SetChange {
  status?: TaskStatus
  /** 新的认领人；空串是放弃认领。 */
  owner?: string
}

/**
 * 改状态、认领、写日志，等同 `pm.py set <id> --by … [--status …] [--owner …] [--note …]`。
 * @param text 文件全文。
 * @param dialect 仓库的方言（日志内容按它的规矩查）。
 * @param change 要改的字段；都不给就只写一条日志。
 * @param options 署名与日志。
 * @returns 新的全文。
 */
export function applySet(text: string, dialect: Dialect, change: SetChange, options: EditOptions): string {
  const by = checkActor(options.by)
  const date = today(options.now)
  let out = text
  let defaultNote = '更新'
  if (change.status !== undefined) {
    const status = checkStatus(change.status)
    out = replaceField(out, 'status', `status: ${status}`)
    defaultNote = `状态 → ${status}`
  }
  if (change.owner !== undefined) {
    const owner = change.owner === '' ? '' : checkActor(change.owner)
    out = replaceField(out, 'owner', `owner: "${owner}"`)
  }
  out = replaceField(out, 'updated', `updated: ${date}`)
  const note = options.note === undefined ? defaultNote : checkLine(options.note, '进度', 500)
  checkForbidden(dialect, note, '进度')
  return appendLogLine(out, `- ${date} ${by}：${note}`)
}

/**
 * 勾上或取消「验收」里的一条。只换方括号里的字符，同时同步 updated、写一条日志
 * （pm.py 没有这个命令，人是直接改文件的；这里补上日志，记下谁勾的）。
 * @param text 文件全文。
 * @param dialect 仓库的方言。
 * @param index 第几条（从 0 起）。
 * @param checked 勾上还是取消。
 * @param options 署名与日志。
 */
export function applyAcceptance(text: string, dialect: Dialect, index: number, checked: boolean, options: EditOptions): string {
  const by = checkActor(options.by)
  if (!Number.isInteger(index) || index < 0) throw new TaskFileError('invalid-input', '验收的序号要是不小于 0 的整数')
  const at = layout(text)
  const marks = acceptanceMarks(text, findSection(sectionSpans(text, at.bodyStart), SECTION_ACCEPTANCE))
  const target = marks[index]
  if (target === undefined) throw new TaskFileError('not-found', '验收里没有这一条')
  let out = text
  if (target.item.checked !== checked) out = out.slice(0, target.mark) + (checked ? 'x' : ' ') + out.slice(target.mark + 1)
  const date = today(options.now)
  out = replaceField(out, 'updated', `updated: ${date}`)
  const brief = target.item.text.length > 40 ? `${target.item.text.slice(0, 40)}…` : target.item.text
  const note = options.note === undefined ? `${checked ? '勾上' : '取消'}验收「${brief}」` : checkLine(options.note, '进度', 500)
  checkForbidden(dialect, note, '进度')
  return appendLogLine(out, `- ${date} ${by}：${note}`)
}

// ---------------------------------------------------------------- 新建

/** 新建任务的入参，和 pm.py add 的参数对应；另外能直接给验收条目。 */
export interface NewTask {
  title: string
  stage: string
  area: string
  /** 匠心必填；Kun 缺省 1。 */
  wave?: number
  priority?: string
  type?: string
  estimate?: string
  depends?: string[]
  refs?: string[]
  /** 背景，可以多行；不给写「（待补充）」。 */
  background?: string
  /** 验收条目，每条一行；不给写一条「（待补充）」。 */
  acceptance?: string[]
}

/** 校验过、补好缺省值的新建入参。 */
export interface CheckedNewTask {
  title: string
  stage: string
  area: string
  wave: number
  priority: string
  type: string
  estimate: string
  depends: string[]
  refs: string[]
  background: string
  acceptance: string[]
}

/**
 * 标题能不能原样写进头部。pm.py 原样写 `title: …`，pm/README.md 说标题不要以 @、反引号开头，
 * 不要有「空格加 #」。另外拦掉 YAML 会读错或读不了的写法（引号、方括号等打头，英文冒号加空格），
 * 让 PyYAML 和简易解析器读出来都一样。
 */
function checkTitle(value: unknown): string {
  const title = checkLine(value, '标题', 120)
  if (/^[@`'"[\]{}!&*>|%?,#-]/.test(title)) throw new TaskFileError('invalid-input', '标题不要以 @、反引号、引号、括号、#、- 这类符号开头')
  if (title.includes(' #')) throw new TaskFileError('invalid-input', '标题里不要有「空格加 #」')
  if (/:(\s|$)/.test(title)) throw new TaskFileError('invalid-input', '标题里不要用英文冒号加空格，可以换成全角冒号')
  return title
}

/**
 * 校验新建入参，补缺省值。依赖、refs 是否真的存在由调用方（知道仓库内容的那一层）再查。
 * @param input 入参，来自网络或模型，类型不可信。
 * @param dialect 仓库的方言。
 */
export function checkNewTask(input: unknown, dialect: Dialect): CheckedNewTask {
  if (!dialect.canCreate) throw new TaskFileError('unsupported', '认不出这个仓库用的是哪种看板，不能在这里新建任务')
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new TaskFileError('invalid-input', '新建任务的参数要是一个对象')
  const raw = input as Record<string, unknown>
  const title = checkTitle(raw.title)
  checkForbidden(dialect, title, '标题')
  const stage = raw.stage
  if (typeof stage !== 'string' || !(stage in dialect.stages)) {
    throw new TaskFileError('invalid-input', `阶段只能是 ${Object.keys(dialect.stages).join('、')} 之一`)
  }
  const area = raw.area
  if (typeof area !== 'string' || !(area in dialect.areas)) {
    throw new TaskFileError('invalid-input', `领域只能是 ${Object.keys(dialect.areas).join('、')} 之一`)
  }
  let wave = raw.wave
  if (wave === undefined) {
    if (dialect.defaultWave === undefined) throw new TaskFileError('invalid-input', '这个仓库新建任务要给工作线（wave）')
    wave = dialect.defaultWave
  }
  if (typeof wave !== 'number' || !Number.isInteger(wave) || !(wave in dialect.waves)) {
    throw new TaskFileError('invalid-input', `工作线只能是 ${Object.keys(dialect.waves).join('、')} 之一`)
  }
  const priority = raw.priority ?? 'P1'
  if (priority !== 'P0' && priority !== 'P1' && priority !== 'P2') throw new TaskFileError('invalid-input', '优先级只能是 P0、P1、P2 之一')
  const type = raw.type ?? 'feature'
  if (typeof type !== 'string' || !dialect.types.includes(type)) throw new TaskFileError('invalid-input', `类型只能是 ${dialect.types.join('、')} 之一`)
  const estimate = raw.estimate ?? '1d'
  if (typeof estimate !== 'string' || !/^\d+(\.\d+)?d$/.test(estimate)) throw new TaskFileError('invalid-input', '估时要写成 3d、0.5d 这样')
  const list = (value: unknown, label: string, check: (item: string) => boolean, max: number): string[] => {
    if (value === undefined) return []
    if (!Array.isArray(value) || value.length > max) throw new TaskFileError('invalid-input', `${label}要是一个数组，最多 ${max} 项`)
    return value.map((item) => {
      const text = checkLine(item, label, 300)
      if (!check(text)) throw new TaskFileError('invalid-input', `${label}里有一项写法不对`)
      return text
    })
  }
  const depends = list(raw.depends, '依赖', item => dialect.idPattern.test(item), 50)
  // refs 写相对仓库根的路径（可带 #小节）或钉住提交的地址；路径不能往上跳、不能是绝对路径，也不能有空白和 YAML 的特殊写法。
  const refs = list(raw.refs, '对应文档', item => !/\s/.test(item) && !/^[\/\\]/.test(item) && !/(^|[\/\\])\.\.([\/\\#]|$)/.test(item)
    && /^[A-Za-z0-9_.\/#:%-]+$/.test(item) && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(item), 50)
  let background = '（待补充）'
  if (raw.background !== undefined && raw.background !== '') {
    if (typeof raw.background !== 'string') throw new TaskFileError('invalid-input', '背景要是文字')
    const text = raw.background.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '')
    if (text.length > 4000) throw new TaskFileError('invalid-input', '背景太长了，最多 4000 个字')
    if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/.test(text)) throw new TaskFileError('invalid-input', '背景里不能有控制字符')
    if (/^(## |---\s*$)/m.test(text)) throw new TaskFileError('invalid-input', '背景里不要有以「## 」开头的行或单独的「---」行')
    if (text !== '') background = text
  }
  checkForbidden(dialect, background, '背景')
  const acceptance = raw.acceptance === undefined ? ['（待补充）'] : list(raw.acceptance, '验收', () => true, 50)
  if (acceptance.length === 0) acceptance.push('（待补充）')
  for (const item of acceptance) checkForbidden(dialect, item, '验收')
  return { title, stage, area, wave, priority, type, estimate, depends, refs, background, acceptance }
}

/**
 * 渲染新任务文件，格式同 pm.py add（Kun 的 add 也是这个格式）。
 * @param id 新编号。
 * @param task 校验过的入参。
 * @param by 署名（已校验）。
 * @param now 测试用：固定今天。
 */
export function renderNewTask(id: string, task: CheckedNewTask, by: string, now?: Date): string {
  if (!isSafeTaskId(id)) throw new TaskFileError('invalid-input', '编号格式不对')
  const date = today(now)
  const lines = [
    '---', `id: ${id}`, `title: ${task.title}`, 'status: todo', `stage: ${task.stage}`, `area: ${task.area}`,
    `wave: ${task.wave}`, `priority: ${task.priority}`, `type: ${task.type}`, 'owner: ""', `estimate: ${task.estimate}`,
    `depends: [${task.depends.join(', ')}]`,
    task.refs.length > 0 ? 'refs:' : 'refs: []',
    ...task.refs.map(ref => `  - ${ref}`),
    `updated: ${date}`, '---', '', '## 背景', '', task.background, '', '## 验收', '',
    ...task.acceptance.map(item => `- [ ] ${item}`), '', '## 进度日志', '', `- ${date} ${checkActor(by)}：创建任务`, '',
  ]
  return lines.join('\n')
}

/**
 * 读出来的字段是不是能在看板上当任务用（编号格式对、和文件名一致）。
 * @param task 读出来的任务。
 * @param fileId 文件名去掉 .md。
 * @param dialect 仓库的方言。
 * @returns 问题的说明，没有问题是 undefined。
 */
export function taskProblem(task: ParsedTask, fileId: string, dialect: Dialect): string | undefined {
  if (task.id !== fileId) return '文件名和头部的 id 不一致'
  if (!dialect.idPattern.test(task.id)) return '编号格式不对'
  for (const key of REQUIRED_FIELDS) if (!(key in task.fields)) return `缺字段 ${key}`
  if (!STATUSES.includes(task.status as TaskStatus)) return '状态的取值不对'
  return undefined
}
