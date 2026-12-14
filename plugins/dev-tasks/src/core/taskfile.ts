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

// ---------------------------------------------------------------- 去两头的空白
// 这几处的文字可能来自别人（任务文件、页面、模型），一律不用 `\s+$` 这类会回溯的正则，
// 免得一长串空白卡住事件循环；都是一遍扫完的写法。

/** 去掉末尾的换行（只去 `\n`），同 Python 的 `rstrip("\n")`。 */
export function stripTrailingNewlines(s: string): string {
  let end = s.length
  while (end > 0 && s.charCodeAt(end - 1) === 10) end--
  return s.slice(0, end)
}

/** 去掉开头的换行（只去 `\n`）。 */
function stripLeadingNewlines(s: string): string {
  let start = 0
  while (start < s.length && s.charCodeAt(start) === 10) start++
  return s.slice(start)
}

/** 去掉开头的空行：开头那段空白里最后一个换行之前的都去掉（等同 `/^\s*\n/`）。 */
function stripLeadingBlankLines(s: string): string {
  const lead = s.length - s.trimStart().length
  if (lead === 0) return s
  const nl = s.lastIndexOf('\n', lead - 1)
  return nl < 0 ? s : s.slice(nl + 1)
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
  const setField = (k: string, v: FieldValue): void => {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return
    Object.defineProperty(data, k, { value: v, writable: true, enumerable: true, configurable: true })
  }
  let key: string | undefined
  for (const raw of fm.split('\n')) {
    const line = raw.trim().startsWith('#') ? '' : (raw.split(' #')[0] ?? '').trimEnd()
    if (line.trim() === '') continue
    // pm.py 是 `^(\w[\w-]*):\s*(.*)$` 再去两头空白；这里只用正则认键名，值直接截出来，结果一样、不回溯。
    const m = /^(\w[\w-]*):/.exec(line)
    if (m !== null) {
      key = m[1] as string
      const val = line.slice(m[0].length).trim()
      if (val === '') setField(key, [])
      else if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1).trim()
        setField(key, inner === '' ? [] : inner.split(/,\s*/).map(scalar))
      } else setField(key, scalar(val))
      continue
    }
    if (/^\s+-\s+/.test(line) && key !== undefined) {
      const current = Object.hasOwn(data, key) ? data[key] : undefined
      const list = Array.isArray(current) ? current : []
      list.push(scalar(line.replace(/^\s+-\s+/, '')))
      setField(key, list)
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

/** 勾选框的开头；后面的文字直接截出来再去两头空白（不用 `\s+(.*)$`，那样遇到长空白会回溯）。 */
const CHECKBOX = /^(\s*)-\s+\[( |x|X)\]\s/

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
        item: { index: out.length, text: line.slice(m[0].length).trim(), checked: m[2] !== ' ', depth: Math.floor(indent / 2) },
        mark,
      })
    }
    pos = lineEnd + 1
  }
  return out
}

function trimBlankLines(s: string): string {
  return stripLeadingBlankLines(s).trimEnd()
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
 * PyYAML 不认的字符（它的可打印字符集以外的，含 U+FFFE、U+FFFF 和落单的代理项）。
 * pm.py 装了 PyYAML 就用它读头部，这类字符会让 validate、build 直接报错；正文里也一并拦掉。
 */
const NON_PRINTABLE = /[^\t\n\r\x20-\x7e\x85\xa0-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u

/** 看不见的格式字符：零宽字符、双向控制符、BOM 等。署名里拦掉，免得两个看起来一样的名字其实不同。 */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u

/**
 * 头部里不加引号的值会被 YAML（PyYAML 照 YAML 1.1）读成别的类型的写法：布尔、空值、整数、浮点、
 * 六十进制、日期时间、合并键；外加 pm.py 简易解析器读成整数的写法。照 PyYAML 的隐式解析规则写。
 */
const YAML_IMPLICIT: readonly RegExp[] = [
  /^(?:yes|Yes|YES|no|No|NO|true|True|TRUE|false|False|FALSE|on|On|ON|off|Off|OFF)$/,
  /^(?:~|null|Null|NULL)$/,
  /^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?(?:0|[1-9][0-9_]*)|[-+]?0x[0-9a-fA-F_]+|[-+]?[1-9][0-9_]*(?::[0-5]?[0-9])+)$/,
  /^(?:[-+]?[0-9][0-9_]*\.[0-9_]*(?:[eE][-+][0-9]+)?|\.[0-9_]+(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/,
  /^(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(?:[Tt]|[ \t]+)[0-9]{1,2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]*)?(?:[ \t]*(?:Z|[-+][0-9]{1,2}(?::[0-9]{2})?))?)$/,
  /^(?:<<|=)$/,
  /^-?\d+$/,
]

/** 一个值不加引号写进头部，会不会被 YAML 读成文字以外的类型。 */
export function readsAsNonString(value: string): boolean {
  return YAML_IMPLICIT.some(re => re.test(value))
}

/** 可能被 YAML 或 pm.py 的简易解析器转成其他类型的标量，用引号保留文字。
 * 两种解析器都认识外层双引号，但简易解析器不处理转义。含双引号或反斜杠的普通标量本身就是文字。
 */
function yamlText(value: string): string {
  const ambiguous = readsAsNonString(value) || /^[-+.~<=\p{Nd}]/u.test(value)
  return ambiguous && !/["\\]/.test(value) ? `"${value}"` : value
}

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
  if (/\s/.test(actor) || actor.includes('：') || /["\\]/.test(actor) || CONTROL.test(value)) {
    throw new TaskFileError('invalid-input', '署名里不能有空白、全角冒号、引号或反斜杠')
  }
  if (NON_PRINTABLE.test(value) || INVISIBLE.test(value)) throw new TaskFileError('invalid-input', '署名里不能有看不见的字符或特殊字符')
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
  if (CONTROL.test(value)) throw new TaskFileError('invalid-input', `${label}只能是一行，不能带换行或控制字符`)
  if (NON_PRINTABLE.test(value)) throw new TaskFileError('invalid-input', `${label}里有不能写进任务文件的特殊字符`)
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
    return `${stripTrailingNewlines(text)}\n${line}\n`
  }
  // 进度日志后面还有别的节：接在这一节最后一行非空内容的后面。
  const head = stripTrailingNewlines(text.slice(0, log.end))
  const rest = text.slice(head.length)
  return `${head}\n${line}\n${rest.startsWith('\n') ? rest.slice(1) : rest}`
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
  checkForbidden(dialect, by, '署名')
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
    if (owner !== '') checkForbidden(dialect, owner, '认领人')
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
  checkForbidden(dialect, by, '署名')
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
  if (!readsAsNonString(title) && /^[@`'"[\]{}!&*>|%?,#-]/.test(title)) throw new TaskFileError('invalid-input', '标题不要以 @、反引号、引号、括号、#、- 这类符号开头')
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
  if (typeof stage !== 'string' || !Object.hasOwn(dialect.stages, stage)) {
    throw new TaskFileError('invalid-input', `阶段只能是 ${Object.keys(dialect.stages).join('、')} 之一`)
  }
  const area = raw.area
  if (typeof area !== 'string' || !Object.hasOwn(dialect.areas, area)) {
    throw new TaskFileError('invalid-input', `领域只能是 ${Object.keys(dialect.areas).join('、')} 之一`)
  }
  let wave = raw.wave
  if (wave === undefined) {
    if (dialect.defaultWave === undefined) throw new TaskFileError('invalid-input', '这个仓库新建任务要给工作线（wave）')
    wave = dialect.defaultWave
  }
  if (typeof wave !== 'number' || !Number.isInteger(wave) || !Object.hasOwn(dialect.waves, wave)) {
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
  // refs 写相对仓库根的路径（可带 #小节）或钉住提交的地址；路径不能往上跳、不能是绝对路径，也不能有空白和 YAML 的特殊写法
  // （结尾的冒号会让 PyYAML 把这一项读成映射）。
  const refs = list(raw.refs, '对应文档', item => !/\s/.test(item) && !/^[\/\\]/.test(item) && !/(^|[\/\\])\.\.([\/\\#]|$)/.test(item)
    && /^[A-Za-z0-9_.\/#:%-]+$/.test(item) && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(item) && !item.endsWith(':')
    && !readsAsNonString(item), 50)
  let background = '（待补充）'
  if (raw.background !== undefined && raw.background !== '') {
    if (typeof raw.background !== 'string') throw new TaskFileError('invalid-input', '背景要是文字')
    // 先查长度再整理：整理是一遍扫完的，但也没必要对超长的输入做。
    if (raw.background.length > 8000) throw new TaskFileError('invalid-input', '背景太长了，最多 4000 个字')
    const text = stripLeadingNewlines(raw.background.replace(/\r\n?/g, '\n')).trimEnd()
    if (text.length > 4000) throw new TaskFileError('invalid-input', '背景太长了，最多 4000 个字')
    if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/.test(text) || NON_PRINTABLE.test(text)) throw new TaskFileError('invalid-input', '背景里不能有控制字符或特殊字符')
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
    '---', `id: ${id}`, `title: ${yamlText(task.title)}`, 'status: todo', `stage: ${task.stage}`, `area: ${task.area}`,
    `wave: ${task.wave}`, `priority: ${task.priority}`, `type: ${task.type}`, 'owner: ""', `estimate: ${task.estimate}`,
    `depends: [${task.depends.join(', ')}]`,
    task.refs.length > 0 ? 'refs:' : 'refs: []',
    ...task.refs.map(ref => `  - ${yamlText(ref)}`),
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
  for (const key of REQUIRED_FIELDS) if (!Object.hasOwn(task.fields, key)) return `缺字段 ${key}`
  if (!STATUSES.includes(task.status as TaskStatus)) return '状态的取值不对'
  return undefined
}
