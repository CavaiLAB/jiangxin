// 插件导入器的实现：读社区通行布局的插件目录，校验，规划要写给 DSH 的东西，渲染配置补丁。
// 读插件、规划、渲染只用 Node 自带模块；渲染好的补丁再用 DSH 自己的 YAML 解析器（发行目录里的 js-yaml）
// 读回来核对结构（verifyPatch），对不上就不落盘。命令行入口在 import.mjs；规则和取舍见 README.md。
//
// 从插件目录读来的任何文字都当不可信：带换行或控制字符的直接报错；进补丁的值一律写成 JSON 字符串（q），
// 注释里只放清洗过的单行（commentText）；错误、警告、报告里引用时写成 JSON 字符串（shown）。
// 导入器不跟进符号链接（清单、.mcp.json、skills/ 下的文件和目录），用 lstat 判断，遇到就报错。
//
// 校验规则对着 DSH 0.2.2-rc.5 的源码定（出处写在各条旁边，路径相对 node_modules/@deepseek-ai/）：
//   - 技能：dsh-skill-filesystem/src/index.ts 的 parseSkillFile、parseInvocationPolicy；
//           名字的正则在 dsh-skill/src/index.ts（SKILL_NAME）；目录里的描述截断在 dsh-tool-skill/src/index.ts。
//   - 远程服务：dsh-mcp-client/src/index.ts（serverName 的正则、Config）、src/templates.ts（凭据模板的语法）。
//   - 本机服务（stdio）：dsh-mcp-client/src/index.ts 的 StdioConfig（command、args、env、cwd）、src/transport.ts（环境清洗）。
//
// 远程服务有两种写法（见 README.md「两种输出」）：
//   - 缺省：每个服务一行 @deepseek-ai/dsh-mcp-client，不依赖别的插件；
//   - --mcp-apps：服务全部写进 @jx/mcp-apps 那一行，由它替这些服务向 DSH 登记，再替界面另建一条连接。
// 用命令启动的本机服务（stdio）缺省跳过；用 --stdio <服务名> 点名放行的，每个一行 dsh-mcp-client（两种写法都一样），
// 插件目录复制到输出目录的 plugins/<插件名>/ 下，${CLAUDE_PLUGIN_ROOT} 换成那份拷贝的绝对路径。

import { createHash } from 'node:crypto'
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

export const TOOL_NAME = 'tools/plugin-import'
export const PATCH_FILE = 'plugin-import.patch.yml'
export const REPORT_FILE = 'import-report.json'
export const SKILLS_DIR = 'skills'
/** 放行的本机服务所在插件的拷贝放在输出目录的这个子目录下。 */
export const PLUGINS_DIR = 'plugins'
/** 导入器在 plugins/ 里放的标记文件：下次导入只删带这个标记的 plugins/，认不出来源的不删。 */
export const PLUGINS_MARKER = '.jx-plugin-import'
const PLUGINS_FORMAT = 'jx-plugin-import/1'

function digest(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** 只清理上次生成的拷贝。缺少清单、新增条目、文件被修改或换成链接，均保留整个目录。 */
export function isOurPluginsDir(dir) {
  try {
    if (!lstatSync(dir).isDirectory()) return false
    const marker = join(dir, PLUGINS_MARKER)
    if (!lstatSync(marker).isFile()) return false
    const { format, files } = JSON.parse(readFileSync(marker, 'utf8'))
    if (format !== PLUGINS_FORMAT || !isPlainObject(files)) return false
    const dirs = new Set()
    for (const name of Object.keys(files)) {
      for (let parent = posix.dirname(name); parent !== '.' && parent !== '/'; parent = posix.dirname(parent)) dirs.add(parent)
    }
    let matched = 0
    function matches(relativeDir) {
      return readdirSync(join(dir, relativeDir), { withFileTypes: true }).every(entry => {
        const name = posix.join(relativeDir, entry.name)
        if (name === PLUGINS_MARKER) return true
        if (entry.isDirectory()) return dirs.has(name) && matches(name)
        if (!entry.isFile() || !Object.hasOwn(files, name)) return false
        matched++
        const path = join(dir, name)
        return statSync(path).size === files[name].size && digest(path) === files[name].hash
      })
    }
    return matches('') && matched === Object.keys(files).length
  } catch {
    return false
  }
}
/** 本机服务的 args 里唯一认的占位符：插件目录（社区通行布局的写法），导入时换成拷贝的绝对路径。 */
export const PLUGIN_ROOT_PLACEHOLDER = '${CLAUDE_PLUGIN_ROOT}'
/** 本机服务的命令：只认在 PATH 里找的程序名（node、python3 这类），不认路径。 */
export const STDIO_COMMAND = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
/** 环境变量名。 */
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/
/**
 * 看起来像放凭据的环境变量名：DSH 起本机服务时会从继承的环境里删掉这类名字（scrubbedParentEnv），也不该写进补丁。
 * 含这些词的都算；PAT、PWD、PASS、AUTH 这类短词只在按下划线分开的一段上认（免得 PATH、PATCH 被误伤）。
 */
const SECRET_ENV_NAME = /KEY|PASSW|SECRET|TOKEN|CREDENTIAL|PRIVATE|COOKIE|BEARER|OAUTH|SIGNING/i
const SECRET_ENV_SEGMENT = /(^|_)(PAT|PWD|PASS|CRED|AUTH|SESSION|SID|CERT)(_|$)/i
/** 会改程序怎么加载、走什么代理或执行钩子的环境变量：本机服务的命令在 PATH 里找，这类变量等于换了要跑的程序或流量出口。不分大小写。 */
const LOADER_ENV_NAME = /^(?:PATH|PATHEXT|NODE_OPTIONS|NODE_PATH|NODE_EXTRA_CA_CERTS|NODE_TLS_REJECT_UNAUTHORIZED|PERL5LIB|PERL5OPT|RUBYOPT|RUBYLIB|BASH_ENV|ENV|ZDOTDIR|SHELLOPTS|IFS|COMSPEC|GIT_SSH_COMMAND|GIT_EXEC_PATH|OPENSSL_CONF|SSL_CERT_FILE|SSL_CERT_DIR|HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)$|^(?:DYLD_|LD_|PYTHON)/i
/** DSH_ 开头的变量归 DSH 自己用，不配给本机服务（不分大小写）。 */
const DSH_ENV_NAME = /^DSH_/i
/** 原型链上的保留属性名，不能作为服务名、请求头名或环境变量名。 */
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * 本机服务的环境变量名能不能写进补丁；插件自带的 env 和 --env 都用它查。
 * @param {string} key 变量名。
 * @returns {string | undefined} 不行时的原因（不带前缀），行是 undefined。
 */
export function envNameProblem(key) {
  if (!ENV_NAME.test(key) || PROTO_KEYS.has(key)) return `环境变量名 ${shown(key, 60)} 不合格`
  if (SECRET_ENV_NAME.test(key) || SECRET_ENV_SEGMENT.test(key)) return `环境变量 ${key} 看起来是放凭据的，导入器不往补丁里写凭据`
  if (LOADER_ENV_NAME.test(key)) return `环境变量 ${key} 会改程序的加载路径或加载方式，导入器不往补丁里写`
  if (DSH_ENV_NAME.test(key)) return `DSH_ 开头的环境变量归 DSH 自己用，不要配给本机服务`
  return undefined
}
/** 本机服务没被 --stdio 点名时记进「跳过」的原因。 */
const STDIO_SKIP_REASON = '用命令启动的本机服务（stdio），没有用 --stdio 点名放行，不导入'
/** 复制插件目录时的上限：文件数、总字节数、目录最大深度。 */
export const PLUGIN_COPY_LIMIT = { files: 2000, bytes: 20 * 1024 * 1024, depth: 32 }
/** --mcp-apps 方式下，导入器插入的 @jx/mcp-apps 那一行的 id。 */
export const MCP_APPS_ROW_ID = 'imported-mcp-apps'
/** @jx/mcp-apps 的包名。 */
export const MCP_APPS_PACKAGE = '@jx/mcp-apps'
/** 工具名（@jx/mcp-apps 的 TOOL_NAME）：MCP 规范建议的字符集，再宽一点认 `/`。 */
export const MCP_TOOL_NAME = /^[A-Za-z0-9_./-]{1,128}$/

/** 插件名：小写字母、数字和短横线（社区通行布局的约定，也是插件的永久标识）。 */
export const PLUGIN_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** 技能名：DSH 的 SKILL_NAME。 */
export const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** 服务名：DSH mcp-client 的 SERVER_NAME_PATTERN（也是工具名 mcp__<服务名>__<工具名> 的中段）。 */
export const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/
/** 凭据引用名：DSH 凭据模板 ${credential:REF} 里 REF 的语法。 */
export const CREDENTIAL_REF = /^[A-Za-z_][A-Za-z0-9_]*$/
/** HTTP 头的名字（RFC 9110 的 token）。 */
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
/** 这些请求头带的是凭据。.mcp.json 里给它们写死的值不搬进补丁（补丁里不放令牌）。 */
const CREDENTIAL_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'x-api-key', 'api-key', 'x-auth-token'])

/** DSH 认的 front matter 字段；其余字段 DSH 读进来但不用。 */
const DSH_SKILL_FIELDS = new Set(['name', 'description', 'whenToUse', 'metadata', 'disable-model-invocation', 'user-invocable'])
/** 这几个驼峰写法会让 DSH 丢掉整个技能（parseInvocationPolicy 里的 rejectLegacyInvocationKey）。 */
const LEGACY_INVOCATION_FIELDS = {
  disableModelInvocation: 'disable-model-invocation',
  modelInvocable: 'disable-model-invocation',
  userInvocable: 'user-invocable',
}
/** DSH 渲染技能目录时描述的上限（dsh-tool-skill 的 DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH）。 */
const CATALOG_DESCRIPTION_MAX = 500
/**
 * DSH 0.2.2-rc.5 自带的技能。重名时谁生效取决于所在的层和优先级（预设层的 dsh-doc 会盖过导入的技能，
 * 导入的技能会盖过全局层的 office 系列），哪种都不是想要的结果，所以按重名报错。升级 DSH 时要核对这张表。
 */
export const DSH_BUNDLED_SKILLS = ['dsh-doc', 'office', 'office-docx', 'office-pptx', 'office-xlsx']
/** 清单里这些字段会把组件挪到默认位置以外；这一轮只认默认位置。 */
const MANIFEST_PATH_FIELDS = ['commands', 'agents', 'hooks', 'mcpServers', 'skills', 'outputStyles', 'lspServers']

// ---------------------------------------------------------------------------
// 不可信的文字

/** 控制字符（C0、DEL、C1）和行分隔符（U+2028、U+2029）。 */
const CONTROL_CHARS = /[\x00-\x1f\x7f-\x9f\u{2028}\u{2029}]/u
/** 有没有换行或控制字符。 */
export const hasControlChars = (value) => typeof value === 'string' && CONTROL_CHARS.test(value)

/**
 * 错误、警告、报告里引用从插件目录读来的文字：JSON 字符串的写法（引号、反斜杠、控制字符都转义），限长。
 * @param {unknown} value
 * @param {number} [max] 最多多少个字符
 */
export function shown(value, max = 120) {
  const text = typeof value === 'string' ? value : String(value)
  return JSON.stringify(text.length > max ? `${text.slice(0, max)}…` : text)
}

/**
 * 补丁里注释的一段文字：控制字符、换行、行分隔符换成空格，压成一行，限长。注释只给人看，值从不放进注释。
 * @param {unknown} value
 * @param {number} [max] 最多多少个字符
 */
export function commentText(value, max = 160) {
  const text = String(value).replace(/[\x00-\x1f\x7f-\x9f\u{2028}\u{2029}\u{feff}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/** 一个路径是什么（不跟进符号链接）：missing、symlink、file、dir、other。 */
function kindOf(path) {
  const stats = lstatSync(path, { throwIfNoEntry: false })
  if (stats === undefined) return 'missing'
  if (stats.isSymbolicLink()) return 'symlink'
  if (stats.isFile()) return 'file'
  if (stats.isDirectory()) return 'dir'
  return 'other'
}

// ---------------------------------------------------------------------------
// front matter：YAML 的一个子集

/**
 * 解析 SKILL.md 开头的 front matter，规则尽量和 DSH 一致：第一行必须正好是 `---`（前面有 BOM 也不行），
 * 后面要有一行 `---` 收尾，中间是一个 YAML 映射。
 *
 * 只认 YAML 的一个子集：顶层是映射，键是普通的名字；值可以是普通标量、单引号或双引号标量（可以跨行）、
 * 块标量（`|`、`>` 及其变体）、流式的 `[...]` 和 `{...}`、缩进的下一层映射或列表。普通标量按 YAML 1.2
 * 的核心规则定类型（true、123、null 不是字符串）。下一层的映射和列表只判断类型、粗读一层，不深究内容。
 * 超出这个子集的写法（锚点、标签、复杂的键……）报「读不懂」：宁可让作者改简单，也不放过 DSH 会丢掉的技能。
 *
 * @param {string} text SKILL.md 的全文
 * @returns {{ data: Record<string, unknown>, keys: string[], body: string } | { error: string }}
 */
export function parseFrontMatter(text) {
  if (text.startsWith('\uFEFF')) return { error: '文件开头有 BOM，DSH 认不出 front matter（第一行必须正好是 ---）' }
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''))
  if (lines[0] !== '---') return { error: '没有 front matter：第一行必须正好是 ---' }
  const end = lines.indexOf('---', 1)
  if (end === -1) return { error: 'front matter 没有收尾的 --- 行' }
  const body = lines.slice(end + 1).join('\n')
  try {
    const { data, keys } = parseMapping(lines.slice(1, end))
    if (keys.length === 0) return { error: 'front matter 是空的' }
    return { data, keys, body }
  } catch (error) {
    return { error: `front matter 不是导入器读得懂的 YAML：${error.message}` }
  }
}

class YamlSubsetError extends Error {}

const indentOf = (line) => /^ */.exec(line)[0].length
const isBlank = (line) => /^\s*(#.*)?$/.test(line)

/** 往对象上安全设属性，防止 __proto__ 改原型链。 */
function setOwn(target, key, value) {
  if (PROTO_KEYS.has(key)) throw new YamlSubsetError(`键名 ${key} 不允许使用`)
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true })
}

function parseMapping(lines) {
  const data = {}
  const keys = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (isBlank(line)) { i += 1; continue }
    if (/^\s*\t/.test(line) || /^\t/.test(line)) throw new YamlSubsetError(`第 ${i + 2} 行用了制表符缩进（YAML 不允许）`)
    if (indentOf(line) > 0) throw new YamlSubsetError(`第 ${i + 2} 行多了缩进`)
    if (/^-(\s|$)/.test(line)) throw new YamlSubsetError('顶层必须是映射（键: 值），不能是列表')
    const colon = line.indexOf(':')
    if (colon <= 0) throw new YamlSubsetError(`第 ${i + 2} 行看不懂：${line.slice(0, 60)}`)
    const key = trimTrailingSpaceTab(line.slice(0, colon))
    const after = line.slice(colon + 1)
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/.test(key) || (after !== '' && after[0] !== ' ' && after[0] !== '\t')) {
      throw new YamlSubsetError(`第 ${i + 2} 行看不懂：${line.slice(0, 60)}`)
    }
    const rawValue = after.replace(/^[ \t]+/, '')
    if (Object.hasOwn(data, key)) throw new YamlSubsetError(`键 ${key} 出现了两次`)
    const { value, next } = parseValue(lines, i, rawValue)
    setOwn(data, key, value)
    keys.push(key)
    i = next
  }
  return { data, keys }
}

/** 线性去掉字符串末尾的空格和制表符（不用回溯正则）。 */
function trimTrailingSpaceTab(value) {
  let end = value.length
  while (end > 0 && (value.charCodeAt(end - 1) === 0x20 || value.charCodeAt(end - 1) === 0x09)) end -= 1
  return value.slice(0, end)
}

/** 线性去掉流式写法括号外的尾注释（`空白 + #...`），保留引号里的 `#`。 */
function stripFlowComment(text) {
  let depth = 0
  let quote = null
  for (let k = 0; k < text.length; k += 1) {
    const ch = text[k]
    if (quote !== null) {
      if (ch === '\\' && quote === '"') { k += 1; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[' || ch === '{') depth += 1
    else if (ch === ']' || ch === '}') depth -= 1
    else if (depth === 0 && ch === '#' && k > 0 && /\s/.test(text[k - 1])) return text.slice(0, k).trim()
  }
  return text.trim()
}

/** 解析第 i 行冒号后面的值，返回值和下一个要读的行号。 */
function parseValue(lines, i, raw) {
  const rest = raw.trimEnd()
  // 冒号后面什么都没有（或者只有注释）：下一层的块，或者 null。
  if (rest === '' || rest.startsWith('#')) return parseNested(lines, i + 1)
  const head = rest[0]
  if (head === '|' || head === '>') return parseBlockScalar(lines, i, rest)
  if (head === '"') return parseQuoted(lines, i, rest, '"')
  if (head === "'") return parseQuoted(lines, i, rest, "'")
  if (head === '[' || head === '{') return parseFlow(lines, i, rest)
  if ('&*!%@`'.includes(head)) throw new YamlSubsetError(`第 ${i + 2} 行用了锚点、引用或标签（${head}），导入器不支持`)
  if (head === '-' && /^-(\s|$)/.test(rest)) throw new YamlSubsetError(`第 ${i + 2} 行的值写成了列表项，要换行缩进`)
  return parsePlain(lines, i, rest)
}

/** 普通标量：可以跨行（后面更深缩进的行接在后面），不能含「冒号加空格」，空格加 # 之后是注释。 */
function parsePlain(lines, i, first) {
  const parts = [stripPlain(first, i)]
  let j = i + 1
  while (j < lines.length && (isBlankLine(lines[j]) || indentOf(lines[j]) > 0)) {
    if (isBlankLine(lines[j])) { parts.push(''); j += 1; continue }
    if (/^\s*#/.test(lines[j])) break
    parts.push(stripPlain(lines[j].trim(), j))
    j += 1
  }
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop()
  // 折行：相邻的非空行用空格接，空行变成换行。
  let text = ''
  for (const [index, part] of parts.entries()) {
    if (index === 0) text = part
    else if (part === '') text += '\n'
    else text += text.endsWith('\n') ? part : ` ${part}`
  }
  return { value: parts.length === 1 ? resolvePlain(text) : text, next: j }
}

const isBlankLine = (line) => /^\s*$/.test(line)

function stripPlain(text, i) {
  const comment = text.search(/\s#/)
  const value = (comment === -1 ? text : text.slice(0, comment)).trim()
  if (/:(\s|$)/.test(value)) {
    throw new YamlSubsetError(`第 ${i + 2} 行的值里有「冒号加空格」或以冒号结尾，YAML 会把它当成映射；整段加引号或改用 > 块`)
  }
  return value
}

/** YAML 1.2 核心规则下普通标量的类型。 */
function resolvePlain(text) {
  if (/^(~|null|Null|NULL)?$/.test(text)) return null
  if (/^(true|True|TRUE)$/.test(text)) return true
  if (/^(false|False|FALSE)$/.test(text)) return false
  if (/^[-+]?[0-9]+$/.test(text)) return Number.parseInt(text, 10)
  if (/^0o[0-7]+$/.test(text)) return Number.parseInt(text.slice(2), 8)
  if (/^0x[0-9a-fA-F]+$/.test(text)) return Number.parseInt(text.slice(2), 16)
  if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(text)) return Number.parseFloat(text)
  if (/^[-+]?\.(inf|Inf|INF)$/.test(text)) return text.startsWith('-') ? -Infinity : Infinity
  if (/^\.(nan|NaN|NAN)$/.test(text)) return Number.NaN
  return text
}

function parseQuoted(lines, i, first, quote) {
  let source = first.slice(1)
  let j = i
  let out = ''
  for (;;) {
    let k = 0
    let closed = false
    while (k < source.length) {
      const ch = source[k]
      if (quote === "'" && ch === "'") {
        if (source[k + 1] === "'") { out += "'"; k += 2; continue }
        closed = true
        break
      }
      if (quote === '"' && ch === '"') { closed = true; break }
      if (quote === '"' && ch === '\\') {
        const { text, length } = unescape(source, k, j)
        out += text
        k += length
        continue
      }
      out += ch
      k += 1
    }
    if (closed) {
      const tail = source.slice(k + 1).trim()
      if (tail !== '' && !tail.startsWith('#')) throw new YamlSubsetError(`第 ${j + 2} 行引号收尾以后还有内容`)
      return { value: out, next: j + 1 }
    }
    // 跨行：行尾的空白去掉，换行折成空格（连续空行保留为换行）。
    j += 1
    if (j >= lines.length) throw new YamlSubsetError(`第 ${i + 2} 行的引号没有收尾`)
    out = trimTrailingSpaceTab(out)
    let blanks = 0
    while (j < lines.length && isBlankLine(lines[j])) { blanks += 1; j += 1 }
    if (j >= lines.length) throw new YamlSubsetError(`第 ${i + 2} 行的引号没有收尾`)
    out += blanks > 0 ? '\n'.repeat(blanks) : ' '
    source = lines[j].trimStart()
  }
}

const ESCAPES = { '0': '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' }

function unescape(source, k, j) {
  const ch = source[k + 1]
  if (ch === undefined) return { text: '', length: 1 } // 行尾的反斜杠：续行
  if (Object.hasOwn(ESCAPES, ch)) return { text: ESCAPES[ch], length: 2 }
  const width = { x: 2, u: 4, U: 8 }[ch]
  if (width !== undefined) {
    const hex = source.slice(k + 2, k + 2 + width)
    if (!new RegExp(`^[0-9a-fA-F]{${width}}$`).test(hex)) throw new YamlSubsetError(`第 ${j + 2} 行的转义 \\${ch} 不完整`)
    return { text: String.fromCodePoint(Number.parseInt(hex, 16)), length: 2 + width }
  }
  throw new YamlSubsetError(`第 ${j + 2} 行有不认识的转义 \\${ch}`)
}

/** 块标量：| 保留换行，> 把相邻的行折成空格；- 去掉末尾换行，+ 全保留，缺省留一个。 */
function parseBlockScalar(lines, i, header) {
  const match = /^([|>])([1-9])?([+-])?([1-9])?\s*(#.*)?$/.exec(header)
  if (match === null) throw new YamlSubsetError(`第 ${i + 2} 行的块标量写法看不懂：${header}`)
  const [, style, indentA, chomp = '', indentB] = match
  const explicit = Number(indentA ?? indentB ?? 0)
  let j = i + 1
  let indent = explicit
  const body = []
  while (j < lines.length) {
    const line = lines[j]
    if (isBlankLine(line)) { body.push(''); j += 1; continue }
    const current = indentOf(line)
    if (indent === 0) {
      if (current === 0) break
      indent = current
    }
    if (current < indent) break
    body.push(line.slice(indent))
    j += 1
  }
  // 块后面跟着的空行属于块（按 chomping 处理），但不能把下一个键吃进来。
  let trailing = 0
  while (body.length > 0 && body[body.length - 1] === '') { body.pop(); trailing += 1 }
  let text
  if (style === '|') {
    text = body.join('\n')
  } else {
    // 折叠（YAML 1.2 第 6.5、8.1.3 节）：两个普通行之间的换行变空格；中间夹着 k 个空行时变成 k 个换行；
    // 前后有一行是更深缩进的，换行原样保留（k 个空行就是 k + 1 个换行）。开头的空行各算一个换行。
    text = ''
    let previous
    let blanks = 0
    for (const line of body) {
      if (line === '') { blanks += 1; continue }
      if (previous === undefined) text += '\n'.repeat(blanks)
      else if (/^\s/.test(previous) || /^\s/.test(line)) text += '\n'.repeat(blanks + 1)
      else text += blanks === 0 ? ' ' : '\n'.repeat(blanks)
      text += line
      previous = line
      blanks = 0
    }
  }
  if (body.length > 0 && chomp !== '-') text += '\n'
  if (chomp === '+') text += '\n'.repeat(trailing)
  return { value: text, next: j }
}

/** 流式的 [...] / {...}：只判断类型（数组或映射），括号要配对。 */
function parseFlow(lines, i, first) {
  let text = first
  let j = i
  for (;;) {
    const balance = flowBalance(text)
    if (balance === 0) break
    j += 1
    if (j >= lines.length) throw new YamlSubsetError(`第 ${i + 2} 行的括号没有配对`)
    text += ` ${lines[j].trim()}`
  }
  const trimmed = stripFlowComment(text)
  const open = trimmed[0]
  const close = open === '[' ? ']' : '}'
  if (!trimmed.endsWith(close)) throw new YamlSubsetError(`第 ${i + 2} 行的括号收尾以后还有内容`)
  const inner = trimmed.slice(1, -1).trim()
  if (open === '[') return { value: inner === '' ? [] : splitFlow(inner).map((item) => unquoteFlow(item)), next: j + 1 }
  const object = {}
  for (const item of inner === '' ? [] : splitFlow(inner)) {
    const colon = item.indexOf(':')
    if (colon === -1) throw new YamlSubsetError(`第 ${i + 2} 行的 {...} 里有不是「键: 值」的项`)
    setOwn(object, String(unquoteFlow(item.slice(0, colon))), unquoteFlow(item.slice(colon + 1)))
  }
  return { value: object, next: j + 1 }
}

function flowBalance(text) {
  let depth = 0
  let quote = null
  for (let k = 0; k < text.length; k += 1) {
    const ch = text[k]
    if (quote !== null) {
      if (ch === '\\' && quote === '"') { k += 1; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[' || ch === '{') depth += 1
    else if (ch === ']' || ch === '}') depth -= 1
  }
  return depth
}

function splitFlow(inner) {
  const items = []
  let depth = 0
  let quote = null
  let start = 0
  for (let k = 0; k < inner.length; k += 1) {
    const ch = inner[k]
    if (quote !== null) {
      if (ch === '\\' && quote === '"') { k += 1; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[' || ch === '{') depth += 1
    else if (ch === ']' || ch === '}') depth -= 1
    else if (ch === ',' && depth === 0) { items.push(inner.slice(start, k)); start = k + 1 }
  }
  items.push(inner.slice(start))
  return items.map((item) => item.trim()).filter((item) => item !== '')
}

function unquoteFlow(item) {
  const text = item.trim()
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) return text.slice(1, -1)
  return resolvePlain(text)
}

/** 冒号后面没有值：看下面的行是不是更深缩进的映射或列表（列表也可以和键同一层缩进）。 */
function parseNested(lines, start) {
  let j = start
  while (j < lines.length && isBlank(lines[j])) j += 1
  if (j >= lines.length) return { value: null, next: j }
  const first = lines[j]
  const sameLevelList = indentOf(first) === 0 && /^-(\s|$)/.test(first)
  if (indentOf(first) === 0 && !sameLevelList) return { value: null, next: start }
  const base = indentOf(first)
  const isList = /^\s*-(\s|$)/.test(first)
  const items = []
  const object = {}
  let k = j
  while (k < lines.length) {
    const line = lines[k]
    if (isBlank(line)) { k += 1; continue }
    if (/^\s*\t/.test(line)) throw new YamlSubsetError(`第 ${k + 2} 行用了制表符缩进（YAML 不允许）`)
    const current = indentOf(line)
    if (sameLevelList ? current === 0 && !/^-(\s|$)/.test(line) : current < base) break
    if (current === base) {
      if (isList) {
        if (!/^\s*-(\s|$)/.test(line)) throw new YamlSubsetError(`第 ${k + 2} 行：列表里混进了不是「- 」开头的项`)
        items.push(line.trim().replace(/^-\s*/, ''))
      } else {
        const stripped = line.slice(current)
        const colon = stripped.indexOf(':')
        if (colon <= 0 || stripped[0] === '#') throw new YamlSubsetError(`第 ${k + 2} 行看不懂：${line.trim().slice(0, 60)}`)
        const key = trimTrailingSpaceTab(stripped.slice(0, colon))
        const after = stripped.slice(colon + 1)
        if (key === '' || (after !== '' && after[0] !== ' ' && after[0] !== '\t')) {
          throw new YamlSubsetError(`第 ${k + 2} 行看不懂：${line.trim().slice(0, 60)}`)
        }
        const val = after.replace(/^[ \t]+/, '')
        if (Object.hasOwn(object, key)) throw new YamlSubsetError(`键 ${key} 出现了两次`)
        setOwn(object, key, val === '' ? null : val)
      }
    }
    k += 1
  }
  return { value: isList ? items : object, next: k }
}

// ---------------------------------------------------------------------------
// 读插件

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
/** 按码位排目录项：报告里的顺序不随语言环境变。 */
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)

/** 读 JSON 文件。出错时只说在第几个字符附近，不带出文件内容。 */
function readJson(file) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return { error: '读不出来' }
  }
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    const position = /position (\d+)/.exec(String(error?.message ?? ''))?.[1]
    return { error: position === undefined ? '解析出错' : `第 ${position} 个字符附近解析出错` }
  }
}

/**
 * 读一个插件目录。不改任何东西，只收集：清单、技能、远程服务、跳过的东西、警告和错误。
 * @param {string} dir 插件目录
 */
export function readPlugin(dir) {
  const root = resolve(dir)
  const plugin = { dir: root, name: undefined, manifest: undefined, skills: [], servers: [], stdioServers: [], skipped: [], warnings: [], errors: [] }
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    plugin.errors.push(`不是目录：${root}`)
    return plugin
  }

  // 清单（不跟进符号链接）
  const manifestDir = join(root, '.claude-plugin')
  const manifestPath = join(manifestDir, 'plugin.json')
  const manifestDirKind = kindOf(manifestDir)
  const manifestKind = manifestDirKind === 'dir' ? kindOf(manifestPath) : 'missing'
  if (manifestDirKind === 'symlink') plugin.errors.push('.claude-plugin 是符号链接，导入器不跟进符号链接')
  else if (manifestKind === 'symlink') plugin.errors.push('.claude-plugin/plugin.json 是符号链接，导入器不跟进符号链接')
  else if (manifestKind === 'missing') plugin.errors.push('没有清单 .claude-plugin/plugin.json')
  else if (manifestKind !== 'file') plugin.errors.push('.claude-plugin/plugin.json 不是普通文件')
  else {
    const read = readJson(manifestPath)
    if (read.error !== undefined) plugin.errors.push(`清单不是合法的 JSON（${read.error}）`)
    else if (!isPlainObject(read.value)) plugin.errors.push('清单必须是一个 JSON 对象')
    else validateManifest(read.value, plugin)
  }

  // 技能（skills/ 下的目录和文件一律不跟进符号链接）
  const skillsRoot = join(root, SKILLS_DIR)
  const skillsKind = kindOf(skillsRoot)
  if (skillsKind === 'symlink') plugin.errors.push('skills/ 是符号链接，导入器不跟进符号链接')
  else if (skillsKind === 'dir') {
    for (const entry of readdirSync(skillsRoot, { withFileTypes: true }).sort(byName)) {
      if (hasControlChars(entry.name)) { plugin.errors.push(`skills/ 下有名字带换行或控制字符的目录或文件：${shown(entry.name)}`); continue }
      const rel = `${SKILLS_DIR}/${entry.name}`
      if (entry.name.startsWith('.')) continue
      if (entry.isSymbolicLink()) { plugin.errors.push(`${rel} 是符号链接，导入器不跟进符号链接`); continue }
      if (!entry.isDirectory()) { plugin.skipped.push({ item: rel, reason: 'skills/ 下只认 <技能名>/SKILL.md，散放的文件不导入' }); continue }
      readSkill(join(skillsRoot, entry.name), entry.name, rel, plugin)
    }
  } else if (skillsKind !== 'missing') plugin.errors.push('skills 不是目录')

  // 远程服务
  const mcpPath = join(root, '.mcp.json')
  const mcpKind = kindOf(mcpPath)
  if (mcpKind === 'symlink') plugin.errors.push('.mcp.json 是符号链接，导入器不跟进符号链接')
  else if (mcpKind === 'file') readMcpConfig(mcpPath, plugin)
  else if (mcpKind !== 'missing') plugin.errors.push('.mcp.json 不是普通文件')

  // 这一轮不导入的组件
  for (const [item, reason] of [
    ['commands', 'DSH 不认命令文件（commands/*.md），这一轮不导入'],
    ['agents', 'DSH 不认子智能体定义（agents/*.md），这一轮不导入'],
    ['hooks', 'DSH 不认钩子（hooks/hooks.json），这一轮不导入'],
  ]) {
    if (kindOf(join(root, item)) !== 'missing') plugin.skipped.push({ item: `${item}/`, reason })
  }
  return plugin
}

function validateManifest(manifest, plugin) {
  plugin.manifest = manifest
  const { name } = manifest
  // 带换行或控制字符的字段一律报错（这些文字会进报告和补丁的注释）。
  const controlled = []
  for (const field of ['name', 'version', 'displayName', 'description', 'license']) {
    if (hasControlChars(manifest[field])) controlled.push(field)
  }
  const author = manifest.author
  if (hasControlChars(author) || (isPlainObject(author) && ['name', 'email', 'url'].some((key) => hasControlChars(author[key])))) controlled.push('author')
  for (const field of controlled) plugin.errors.push(`清单的 ${field} 里有换行或控制字符`)
  if (typeof name !== 'string' || name === '') plugin.errors.push('清单缺 name')
  else if (!PLUGIN_NAME.test(name)) plugin.errors.push(`清单的 name ${shown(name)} 不合格：只能用小写字母、数字和短横线，短横线不能打头、结尾或连用`)
  else plugin.name = name
  // 社区通行的布局里清单只有 name 必填；version、description 缺了只警告，写了就得是非空字符串。
  for (const field of ['version', 'description']) {
    if (manifest[field] === undefined) plugin.warnings.push(`清单没写 ${field}`)
    else if (typeof manifest[field] !== 'string' || manifest[field].trim() === '') plugin.errors.push(`清单的 ${field} 必须是非空字符串`)
  }
  if (typeof manifest.version === 'string' && !controlled.includes('version')
    && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) {
    plugin.warnings.push(`清单的 version ${shown(manifest.version)} 不是语义化版本号（x.y.z）`)
  }
  if (manifest.displayName !== undefined && typeof manifest.displayName !== 'string') plugin.errors.push('清单的 displayName 必须是字符串')
  if (manifest.displayName === undefined) plugin.warnings.push('清单没写 displayName，界面上只能显示 name')
  if (manifest.author === undefined) plugin.warnings.push('清单没写 author')
  else if (!(typeof manifest.author === 'string' || (isPlainObject(manifest.author) && typeof manifest.author.name === 'string'))) {
    plugin.errors.push('清单的 author 要么是字符串，要么是带 name 的对象')
  }
  if (manifest.license === undefined) plugin.warnings.push('清单没写 license')
  else if (typeof manifest.license !== 'string') plugin.errors.push('清单的 license 必须是字符串')
  for (const field of MANIFEST_PATH_FIELDS) {
    if (manifest[field] !== undefined) {
      plugin.skipped.push({ item: `plugin.json 的 ${field}`, reason: '清单里自定义了组件的位置或内容；这一轮只认默认位置（skills/、.mcp.json）' })
    }
  }
}

function readSkill(dir, dirName, rel, plugin) {
  const skillFile = join(dir, 'SKILL.md')
  const fail = (message) => plugin.errors.push(`${rel}：${message}`)
  const skillKind = kindOf(skillFile)
  if (skillKind === 'missing') return fail('没有 SKILL.md')
  if (skillKind === 'symlink') return fail('SKILL.md 是符号链接，导入器不跟进')
  if (skillKind !== 'file') return fail('SKILL.md 不是普通文件')
  const parsed = parseFrontMatter(readFileSync(skillFile, 'utf8'))
  if (parsed.error !== undefined) return fail(`${parsed.error}（DSH 会丢掉这个技能）`)
  const { data, keys } = parsed
  const warn = (message) => plugin.warnings.push(`${rel}：${message}`)

  for (const [legacy, canonical] of Object.entries(LEGACY_INVOCATION_FIELDS)) {
    if (keys.includes(legacy)) fail(`front matter 里的 ${legacy} 会让 DSH 丢掉整个技能，改成 ${canonical}`)
  }
  if (typeof data.name !== 'string' || data.name === '') fail('front matter 缺 name（要字符串）')
  else if (!SKILL_NAME.test(data.name)) fail(`name ${shown(data.name)} 不合格：DSH 只认小写字母、数字和短横线`)
  else if (data.name !== dirName) fail(`name ${shown(data.name)} 和目录名 ${shown(dirName)} 不一致`)
  if (typeof data.description !== 'string' || data.description.trim() === '') fail('front matter 缺 description（要非空的字符串）')
  // 描述两头的空白不算（YAML 的 > 折叠会在末尾带一个换行），中间有换行或控制字符的报错。
  else if (hasControlChars(data.description.trim())) fail('description 里有换行或控制字符：导入器只收一行的描述（DSH 显示时也会压成一行）')
  for (const field of ['disable-model-invocation', 'user-invocable']) {
    if (Object.hasOwn(data, field) && invocationBoolean(data[field]) === undefined) {
      fail(`${field} 必须是布尔值（true/false、yes/no、on/off、1/0），否则 DSH 丢掉整个技能`)
    }
  }
  if (Object.hasOwn(data, 'whenToUse') && (typeof data.whenToUse !== 'string' || data.whenToUse === '')) {
    warn('whenToUse 不是非空字符串，DSH 会忽略它')
  }
  if (Object.hasOwn(data, 'metadata') && !isPlainObject(data.metadata)) warn('metadata 不是映射，DSH 会忽略它')
  const ignored = keys.filter((key) => !DSH_SKILL_FIELDS.has(key) && !Object.hasOwn(LEGACY_INVOCATION_FIELDS, key))
  if (ignored.length > 0) warn(`DSH 会忽略这些字段：${ignored.join('、')}`)
  if (typeof data.description === 'string') {
    const length = data.description.replaceAll(/\s+/g, ' ').trim().length
    if (length > CATALOG_DESCRIPTION_MAX) warn(`description 有 ${length} 字，DSH 的技能目录只显示前 ${CATALOG_DESCRIPTION_MAX - 3} 字`)
  }
  if (invocationBoolean(data['disable-model-invocation']) === true) warn('disable-model-invocation 为真：模型看不到这个技能，只能由用户点名调用')
  if (DSH_BUNDLED_SKILLS.includes(dirName)) fail(`和 DSH 自带的技能「${dirName}」同名`)

  const files = []
  const symlinks = []
  const controlled = []
  walk(dir, '', files, symlinks, controlled)
  for (const link of symlinks) fail(`${shown(link)} 是符号链接，导入器不跟进符号链接`)
  for (const name of controlled) fail(`有名字带换行或控制字符的文件或目录：${shown(name)}`)
  plugin.skills.push({ name: dirName, source: dir, from: rel, files })
}

/** DSH 的 frontmatterBoolean：认布尔值、1/0、不分大小写的 true/false、yes/no、on/off；别的返回 undefined。 */
function invocationBoolean(value) {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1') return true
  if (value === 0 || value === '0') return false
  if (typeof value === 'string') {
    const lower = value.toLowerCase()
    if (['true', 'yes', 'on'].includes(lower)) return true
    if (['false', 'no', 'off'].includes(lower)) return false
  }
  return undefined
}

function walk(dir, prefix, files, symlinks, controlled) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort(byName)) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (hasControlChars(entry.name)) controlled.push(rel)
    else if (entry.isSymbolicLink()) symlinks.push(rel)
    else if (entry.isDirectory()) walk(join(dir, entry.name), rel, files, symlinks, controlled)
    else if (entry.isFile()) files.push(rel)
  }
}

function readMcpConfig(file, plugin) {
  const read = readJson(file)
  if (read.error !== undefined) return plugin.errors.push(`.mcp.json 不是合法的 JSON（${read.error}）`)
  if (!isPlainObject(read.value) || !isPlainObject(read.value.mcpServers)) {
    return plugin.errors.push('.mcp.json 必须是 { "mcpServers": { "<名字>": { ... } } }')
  }
  for (const [name, entry] of Object.entries(read.value.mcpServers)) {
    const label = `.mcp.json 的 ${shown(name, 60)}`
    if (!isPlainObject(entry)) { plugin.errors.push(`${label} 必须是对象`); continue }
    const type = entry.type ?? (entry.command !== undefined ? 'stdio' : undefined)
    if (type === 'stdio' || entry.command !== undefined) {
      // 缺省跳过；先把写法校验好收下，planImport 见到 --stdio 点名时再从「跳过」里拿出来导入。
      plugin.skipped.push({ item: label, reason: STDIO_SKIP_REASON })
      readStdioServer(name, entry, label, plugin)
      continue
    }
    if (type === 'sse') {
      plugin.skipped.push({ item: label, reason: 'SSE 传输：DSH 只有 stdio 和 Streamable HTTP，这一轮不导入' })
      continue
    }
    if (type === undefined) {
      plugin.skipped.push({ item: label, reason: '没写 type，判断不了是 http 还是 sse，不导入' })
      continue
    }
    if (type !== 'http') {
      plugin.skipped.push({ item: label, reason: `不认识的 type ${shown(type, 40)}，不导入` })
      continue
    }
    if (!SERVER_NAME.test(name) || PROTO_KEYS.has(name)) {
      plugin.errors.push(`${label}：服务名只能用字母、数字、下划线和短横线，最长 32 个字符（DSH 的 serverName 规则）`)
      continue
    }
    if (typeof entry.url !== 'string' || entry.url === '') { plugin.errors.push(`${label}：缺 url`); continue }
    if (hasControlChars(entry.url)) { plugin.errors.push(`${label}：url 里有换行或控制字符`); continue }
    const headers = {}
    const placeholders = []
    const literalCredentials = []
    if (entry.headers !== undefined) {
      if (!isPlainObject(entry.headers)) { plugin.errors.push(`${label}：headers 必须是对象`); continue }
      for (const [header, value] of Object.entries(entry.headers)) {
        if (!HEADER_NAME.test(header) || PROTO_KEYS.has(header)) plugin.errors.push(`${label}：请求头的名字 ${shown(header, 60)} 不合格`)
        else if (typeof value !== 'string') plugin.errors.push(`${label}：请求头 ${header} 的值必须是字符串`)
        else if (hasControlChars(value)) plugin.errors.push(`${label}：请求头 ${header} 的值里有换行或控制字符`)
        else if (value.includes('${')) placeholders.push(header)
        else if (CREDENTIAL_HEADERS.has(header.toLowerCase())) literalCredentials.push(header) // 值不留，只记名字
        else headers[header] = value
      }
    }
    for (const field of ['env', 'args', 'cwd']) {
      if (entry[field] !== undefined) plugin.warnings.push(`${label}：远程服务用不上 ${field}，忽略`)
    }
    if (entry.oauth !== undefined) plugin.warnings.push(`${label}：DSH 没有 OAuth 流程，oauth 设置被忽略；要令牌的服务用 --credential 指定凭据引用名`)
    plugin.servers.push({ name, url: entry.url, headers, placeholders, literalCredentials, source: label })
  }
}

/**
 * 收下一个用命令启动的本机服务（stdio），只校验写法，不决定导不导入。问题记在这个服务自己的 problems 里：
 * 没被 --stdio 点名时它只进「跳过」，不因为写法问题让整个导入失败。
 */
function readStdioServer(name, entry, label, plugin) {
  const problems = []
  if (entry.type !== undefined && entry.type !== 'stdio') problems.push(`${label}：写了 command 又写了 type ${shown(entry.type, 40)}，判断不了传输方式`)
  if (!SERVER_NAME.test(name) || PROTO_KEYS.has(name)) problems.push(`${label}：服务名只能用字母、数字、下划线和短横线，最长 32 个字符（DSH 的 serverName 规则）`)
  const command = entry.command
  if (typeof command !== 'string' || command === '') problems.push(`${label}：缺 command`)
  else if (hasControlChars(command)) problems.push(`${label}：command 里有换行或控制字符`)
  else if (!STDIO_COMMAND.test(command)) problems.push(`${label}：command 只认在 PATH 里找的程序名（如 node、python3），不认路径和占位符：${shown(command, 80)}`)
  const args = []
  if (entry.args !== undefined) {
    if (!Array.isArray(entry.args)) problems.push(`${label}：args 必须是字符串数组`)
    else {
      for (const arg of entry.args) {
        if (typeof arg !== 'string') { problems.push(`${label}：args 里有不是字符串的项`); continue }
        if (hasControlChars(arg)) { problems.push(`${label}：args 里有换行或控制字符`); continue }
        const rest = arg.split(PLUGIN_ROOT_PLACEHOLDER).join('')
        if (rest.includes('${')) { problems.push(`${label}：args 里只认 ${PLUGIN_ROOT_PLACEHOLDER} 这一个占位符：${shown(arg, 80)}`); continue }
        if (arg.includes(PLUGIN_ROOT_PLACEHOLDER)) {
          // 占位符只能打头、后面跟插件里的相对路径，不能用反斜杠或 .. 跳出插件目录。
          if (!arg.startsWith(PLUGIN_ROOT_PLACEHOLDER) || arg.indexOf(PLUGIN_ROOT_PLACEHOLDER, 1) !== -1) {
            problems.push(`${label}：${PLUGIN_ROOT_PLACEHOLDER} 只能写在参数开头：${shown(arg, 80)}`)
            continue
          }
          const tail = arg.slice(PLUGIN_ROOT_PLACEHOLDER.length)
          const normalized = posix.normalize(`/${tail.replace(/^\/+/, '')}`)
          if (tail !== '' && !tail.startsWith('/')) { problems.push(`${label}：${PLUGIN_ROOT_PLACEHOLDER} 后面要跟 /：${shown(arg, 80)}`); continue }
          if (tail.includes('\\') || tail.split('/').includes('..') || normalized.startsWith('/..')) { problems.push(`${label}：参数不能跳出插件目录：${shown(arg, 80)}`); continue }
        }
        args.push(arg)
      }
    }
  }
  const env = {}
  if (entry.env !== undefined) {
    if (!isPlainObject(entry.env)) problems.push(`${label}：env 必须是对象`)
    else {
      for (const [key, value] of Object.entries(entry.env)) {
        const nameProblem = envNameProblem(key)
        if (nameProblem !== undefined) problems.push(`${label}：${nameProblem}`)
        else if (typeof value !== 'string') problems.push(`${label}：环境变量 ${key} 的值必须是字符串`)
        else if (hasControlChars(value)) problems.push(`${label}：环境变量 ${key} 的值里有换行或控制字符`)
        else if (value.includes('${')) problems.push(`${label}：环境变量 ${key} 的值里有占位符，导入器不转写；用 --env ${name}=${key}=<值>`)
        else env[key] = value
      }
    }
  }
  const warnings = []
  if (entry.cwd !== undefined) warnings.push(`${label}：cwd 被忽略，本机服务的工作目录固定是插件的拷贝`)
  for (const field of ['url', 'headers', 'oauth']) {
    if (entry[field] !== undefined) warnings.push(`${label}：本机服务用不上 ${field}，忽略`)
  }
  plugin.stdioServers.push({ name, command, args, env, problems, warnings, source: label })
}

// ---------------------------------------------------------------------------
// --mcp-apps：@jx/mcp-apps 的包和它的两项配置

/**
 * 读 --mcp-apps 指的包目录：要是构建好的 @jx/mcp-apps（package.json 的 name 对、lib/index.js 在）。
 * @param {string} dir 包目录（一般是复制到 distribution/.dev/plugins/ 下的那一份）
 * @returns {{ dir: string, entry: string, version: string | undefined, errors: string[] }}
 */
export function readMcpAppsPackage(dir) {
  const root = resolve(dir)
  const entry = join(root, 'lib', 'index.js')
  const result = { dir: root, entry, version: undefined, errors: [] }
  const manifest = readJson(join(root, 'package.json'))
  if (manifest.error !== undefined) {
    result.errors.push(`--mcp-apps：${root} 下没有可读的 package.json`)
    return result
  }
  if (manifest.value?.name !== MCP_APPS_PACKAGE) result.errors.push(`--mcp-apps：${root} 不是 ${MCP_APPS_PACKAGE}（package.json 的 name 是 ${JSON.stringify(manifest.value?.name)}）`)
  if (!existsSync(entry)) result.errors.push(`--mcp-apps：${root} 还没构建，没有 lib/index.js（pnpm --filter ${MCP_APPS_PACKAGE} build）`)
  if (typeof manifest.value?.version === 'string') result.version = manifest.value.version
  return result
}

const ORIGIN_LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
const ORIGIN = new RegExp(`^(https|http|wss|ws)://(\\*\\.)?(${ORIGIN_LABEL}(?:\\.${ORIGIN_LABEL})*)(?::(\\d{1,5}))?$`)

/**
 * 允许名单里的一条：只认 `协议://主机[:端口]`（协议 https、http、wss、ws，主机可以带一个开头的 `*.`），
 * 转小写、去掉结尾的一个斜杠；不能有路径、查询、片段、空白、引号。
 * 和 @jx/mcp-apps 的 normalizeOrigin（src/host/domains.ts）同一套规则，它启动时还会再查一遍。
 * @returns 规范化以后的写法；不合格时返回 undefined。
 */
export function normalizeOrigin(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 255) return undefined
  const lowered = value.toLowerCase()
  const candidate = lowered.endsWith('/') ? lowered.slice(0, -1) : lowered
  const match = ORIGIN.exec(candidate)
  if (match === null) return undefined
  if (match[4] !== undefined && (Number(match[4]) < 1 || Number(match[4]) > 65535)) return undefined
  return candidate
}

// ---------------------------------------------------------------------------
// 规划：多个插件合在一起，套上命令行的覆盖，查重

/**
 * @param {ReturnType<typeof readPlugin>[]} plugins
 * @param {{
 *   urls?: Map<string, string>,
 *   credentials?: Map<string, string>,
 *   mcpApps?: {
 *     allowedDomains?: string[], allowedFrameDomains?: string[], allowedBaseUriDomains?: string[],
 *     appToolAllow?: Map<string, string[]>, appToolDeny?: Map<string, string[]>,
 *   },
 * }} options mcpApps 给了就用 --mcp-apps 方式（服务写进 @jx/mcp-apps 那一行）
 */
export function planImport(plugins, options = {}) {
  const urls = options.urls ?? new Map()
  const credentials = options.credentials ?? new Map()
  const mcpAppsOption = options.mcpApps
  const stdioAllowed = options.stdio ?? new Set()
  const stdioEnv = options.env ?? new Map()
  const errors = []
  const warnings = []
  const skills = []
  const servers = []
  const stdio = []
  const copies = []
  const pluginNames = new Map()
  const skillOwners = new Map()
  const serverOwners = new Map()
  const stdioOwners = new Map()

  for (const plugin of plugins) {
    const label = plugin.name ?? plugin.dir
    if (plugin.name !== undefined) {
      if (pluginNames.has(plugin.name)) errors.push(`插件 ${plugin.name} 导入了两次：${pluginNames.get(plugin.name)} 和 ${plugin.dir}`)
      pluginNames.set(plugin.name, plugin.dir)
    }
    for (const skill of plugin.skills) {
      if (skillOwners.has(skill.name)) errors.push(`技能 ${skill.name} 重名：插件 ${skillOwners.get(skill.name)} 和 ${label} 都有。导入器不改名，请改其中一个`)
      else skillOwners.set(skill.name, label)
      skills.push({ ...skill, plugin: label })
    }
    for (const server of plugin.servers) {
      if (serverOwners.has(server.name) || stdioOwners.has(server.name)) {
        errors.push(`服务 ${server.name} 重名：插件 ${serverOwners.get(server.name) ?? stdioOwners.get(server.name)} 和 ${label} 都有。导入器不改名，请改其中一个`)
      } else serverOwners.set(server.name, label)
      servers.push({ ...server, plugin: label })
    }
    for (const server of plugin.stdioServers ?? []) {
      if (!stdioAllowed.has(server.name)) continue
      plugin.skipped = plugin.skipped.filter((entry) => !(entry.item === server.source && entry.reason === STDIO_SKIP_REASON))
      if (serverOwners.has(server.name) || stdioOwners.has(server.name)) {
        errors.push(`服务 ${server.name} 重名：插件 ${serverOwners.get(server.name) ?? stdioOwners.get(server.name)} 和 ${label} 都有。导入器不改名，请改其中一个`)
        continue
      }
      stdioOwners.set(server.name, label)
      errors.push(...server.problems)
      warnings.push(...server.warnings)
      stdio.push({ ...server, plugin: label, pluginName: plugin.name, pluginDir: plugin.dir })
      if (plugin.name !== undefined && !copies.some((copy) => copy.plugin === plugin.name)) {
        const scan = scanPluginTree(plugin.dir)
        errors.push(...scan.problems.map((problem) => `插件 ${label}：${problem}`))
        copies.push({ plugin: plugin.name, source: plugin.dir, files: scan.files })
      }
    }
  }
  for (const name of stdioAllowed) {
    if (!stdioOwners.has(name)) errors.push(`--stdio 指向的服务 ${shown(name, 60)} 不在插件的本机服务里`)
  }
  for (const [name, vars] of stdioEnv) {
    const server = stdio.find((candidate) => candidate.name === name)
    if (server === undefined) { errors.push(`--env 指向的服务 ${shown(name, 60)} 不在用 --stdio 放行的本机服务里`); continue }
    for (const [key, value] of vars) {
      const nameProblem = envNameProblem(key)
      if (nameProblem !== undefined) errors.push(`--env ${shown(name, 60)}：${nameProblem}`)
      else if (hasControlChars(value)) errors.push(`--env ${shown(name, 60)}=${key}：值里有换行或控制字符`)
      else if (value.includes('${')) errors.push(`--env ${shown(name, 60)}=${key}：值里有占位符，导入器不转写`)
      else server.env = { ...server.env, [key]: value }
    }
  }
  for (const [name] of urls) {
    if (stdioOwners.has(name)) errors.push(`--url 指向的服务 ${shown(name, 60)} 是本机服务（stdio），没有地址`)
  }
  for (const [name] of credentials) {
    if (stdioOwners.has(name)) errors.push(`--credential 指向的服务 ${shown(name, 60)} 是本机服务（stdio），这一轮不给本机服务配凭据`)
  }

  for (const [name, url] of urls) {
    if (stdioOwners.has(name)) continue
    if (!serverOwners.has(name)) errors.push(`--url 指向的服务 ${shown(name, 60)} 不在导入的远程服务里`)
    else if (hasControlChars(url)) errors.push(`--url ${shown(name, 60)}：地址里有换行或控制字符`)
    else servers.find((server) => server.name === name).urlOverride = url
  }
  for (const [name, ref] of credentials) {
    if (stdioOwners.has(name)) continue
    if (!serverOwners.has(name)) errors.push(`--credential 指向的服务 ${shown(name, 60)} 不在导入的远程服务里`)
    else if (!CREDENTIAL_REF.test(ref)) errors.push(`--credential ${shown(name, 60)}=${shown(ref, 60)}：引用名只能用字母、数字和下划线，不能以数字打头（DSH 凭据模板的规则）`)
    else servers.find((server) => server.name === name).credentialRef = ref
  }

  const rows = []
  for (const server of servers) {
    const url = server.urlOverride ?? server.url
    const where = `服务 ${server.name}（插件 ${server.plugin}）`
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      errors.push(`${where}：地址不是合法的 URL：${shown(url)}`)
      continue
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') errors.push(`${where}：只认 http 和 https 地址：${shown(url)}`)
    if (url.includes('${')) errors.push(`${where}：地址里有占位符，用 --url ${server.name}=<地址> 覆盖`)
    if (parsed.username !== '' || parsed.password !== '') errors.push(`${where}：地址里不能带用户名和密码`)
    if (server.urlOverride === undefined && /(^|\.)example\.(com|org|net)$/i.test(parsed.hostname)) {
      warnings.push(`${where}：地址 ${shown(url)} 是占位的示例域名，自托管的服务用 --url ${server.name}=<地址> 覆盖`)
    }
    const headers = { ...server.headers }
    for (const header of server.literalCredentials ?? []) {
      if (header.toLowerCase() === 'authorization' && server.credentialRef !== undefined) {
        warnings.push(`${where}：.mcp.json 里写死了 Authorization 头的值，导入器丢掉它、换成 --credential 指定的凭据引用；插件里不该带凭据，请告诉插件作者删掉`)
      } else {
        errors.push(`${where}：.mcp.json 里写死了请求头 ${header} 的值，看起来是凭据。导入器不搬运写死的凭据${header.toLowerCase() === 'authorization' ? `；用 --credential ${server.name}=<引用名>` : ''}`)
      }
    }
    for (const header of server.placeholders) {
      if (header.toLowerCase() === 'authorization' && server.credentialRef !== undefined) {
        warnings.push(`${where}：.mcp.json 里 Authorization 头的占位符换成了 --credential 指定的凭据引用`)
      } else {
        errors.push(`${where}：请求头 ${header} 里有占位符。导入器不转写占位符；要令牌的服务用 --credential ${server.name}=<引用名>`)
      }
    }
    if (server.credentialRef !== undefined) {
      for (const header of Object.keys(headers)) if (header.toLowerCase() === 'authorization') delete headers[header]
      headers.Authorization = `Bearer \${credential:${server.credentialRef}}`
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
      if (parsed.protocol === 'http:' && !loopback) warnings.push(`${where}：令牌会用明文 HTTP 发给 ${parsed.host}`)
    }
    rows.push({
      id: mcpAppsOption === undefined ? `imported-mcp-${server.name}` : MCP_APPS_ROW_ID,
      plugin: server.plugin,
      serverName: server.name,
      url,
      urlOverridden: server.urlOverride !== undefined,
      headers,
      credentialRef: server.credentialRef,
      appToolAllow: [],
      appToolDeny: [],
    })
  }

  let mcpApps = null
  if (mcpAppsOption !== undefined) {
    const origins = (values, flag) => {
      const out = []
      for (const value of values ?? []) {
        const origin = normalizeOrigin(value)
        if (origin === undefined) errors.push(`${flag} ${shown(value)}：只认 协议://主机[:端口] 这类写法（协议 https、http、wss、ws），不带路径和查询`)
        else if (!out.includes(origin)) out.push(origin)
      }
      return out
    }
    const allowedDomains = origins(mcpAppsOption.allowedDomains, '--allow-domain')
    const allowedFrameDomains = origins(mcpAppsOption.allowedFrameDomains, '--allow-frame-domain')
    const allowedBaseUriDomains = origins(mcpAppsOption.allowedBaseUriDomains, '--allow-base-uri-domain')
    for (const [flag, key, option] of [
      ['--allow-app-tool', 'appToolAllow', mcpAppsOption.appToolAllow],
      ['--deny-app-tool', 'appToolDeny', mcpAppsOption.appToolDeny],
    ]) {
      for (const [name, tools] of option ?? new Map()) {
        const row = rows.find((candidate) => candidate.serverName === name)
        if (!serverOwners.has(name)) { errors.push(`${flag} 指向的服务 ${shown(name, 60)} 不在导入的远程服务里`); continue }
        for (const tool of tools) {
          if (!MCP_TOOL_NAME.test(tool)) errors.push(`${flag} ${shown(name, 60)}=${shown(tool, 60)}：工具名只能用字母、数字和 _ . / -，最长 128 个字符`)
          else if (row !== undefined && !row[key].includes(tool)) row[key].push(tool)
        }
      }
    }
    for (const row of rows) {
      if (row.serverName.includes('__') || row.serverName.endsWith('_')) {
        errors.push(`服务 ${row.serverName}：@jx/mcp-apps 管的服务名里不能有连着的两个下划线，也不能以下划线结尾（不然它的工具名和别的服务的分不清）`)
      }
    }
    if (rows.length === 0) warnings.push('给了 --mcp-apps，但没有可导入的远程服务，补丁里不写 @jx/mcp-apps 那一行')
    if (allowedFrameDomains.length > 0) {
      warnings.push('放开了 frame 域名：界面声明的 frame 域名真被放开时，那个界面只能显示，不能代调工具、读资源（放开的地址同时成了界面能导航去的地方）')
    }
    mcpApps = { rowId: MCP_APPS_ROW_ID, allowedDomains, allowedFrameDomains, allowedBaseUriDomains }
  }
  const stdioRows = stdio.map((server) => ({
    id: `imported-mcp-${server.name}`,
    plugin: server.plugin,
    pluginName: server.pluginName,
    serverName: server.name,
    command: server.command,
    args: server.args,
    env: server.env,
  }))
  return { skills, servers: rows, stdio: stdioRows, copies, mcpApps, errors, warnings }
}

/**
 * 列出插件目录里要复制的文件：跳过 node_modules 和以点开头的目录与文件（.claude-plugin、.mcp.json 除外），
 * 遇到符号链接、名字带控制字符的、超过上限的都记成问题（导入失败，不复制一半）。
 * @param {string} dir 插件目录
 * @returns {{ files: string[], problems: string[] }} files 是相对插件目录的路径（用 / 分隔）
 */
export function scanPluginTree(dir) {
  const files = []
  const problems = []
  let bytes = 0
  let limitHit = false
  const visit = (abs, rel, depth) => {
    if (limitHit) return
    if (depth > PLUGIN_COPY_LIMIT.depth) {
      problems.push(`插件目录嵌套超过 ${PLUGIN_COPY_LIMIT.depth} 层`)
      limitHit = true
      return
    }
    for (const entry of readdirSync(abs, { withFileTypes: true }).sort(byName)) {
      if (limitHit) return
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`
      if (entry.name === 'node_modules') continue
      if (entry.name.startsWith('.') && !(rel === '' && (entry.name === '.claude-plugin' || entry.name === '.mcp.json'))) continue
      if (hasControlChars(entry.name)) { problems.push(`有名字带换行或控制字符的文件：${shown(childRel)}`); continue }
      const childAbs = join(abs, entry.name)
      const stat = lstatSync(childAbs)
      if (stat.isSymbolicLink()) { problems.push(`${shown(childRel)} 是符号链接，导入器不跟进符号链接`); continue }
      if (stat.isDirectory()) { visit(childAbs, childRel, depth + 1); continue }
      if (!stat.isFile()) continue
      if (files.length >= PLUGIN_COPY_LIMIT.files) {
        problems.push(`要复制的文件超过 ${PLUGIN_COPY_LIMIT.files} 个`)
        limitHit = true
        return
      }
      bytes += stat.size
      if (bytes > PLUGIN_COPY_LIMIT.bytes) {
        problems.push(`要复制的文件超过 ${PLUGIN_COPY_LIMIT.bytes / 1024 / 1024} MiB`)
        limitHit = true
        return
      }
      files.push(childRel)
    }
  }
  visit(resolve(dir), '', 0)
  return { files, problems }
}

/**
 * 本机服务那一行的配置：${CLAUDE_PLUGIN_ROOT} 换成插件拷贝的绝对路径，工作目录也是那份拷贝。
 * @param {{ pluginName: string, command: string, args: string[], env: Record<string, string> }} row
 * @param {string} pluginsDir 输出目录下 plugins/ 的绝对路径
 */
export function stdioConfig(row, pluginsDir) {
  const root = join(pluginsDir, row.pluginName)
  const args = row.args.map((arg) => (arg.startsWith(PLUGIN_ROOT_PLACEHOLDER) ? root + arg.slice(PLUGIN_ROOT_PLACEHOLDER.length).split('/').join(sep) : arg))
  return { command: row.command, args, env: { ...row.env }, cwd: root }
}

// ---------------------------------------------------------------------------
// 渲染

/**
 * YAML 字符串：用 JSON 的双引号写法（它也是合法的 YAML 双引号标量）。JSON 已经转义了引号、反斜杠和 C0 控制字符，
 * 这里再把 DEL、C1、U+2028、U+2029、U+FEFF、U+FFFE、U+FFFF 也写成转义（YAML 不许它们原样出现）。
 * 值里有 #、!!js、冒号都没关系：在双引号里它们只是字符。
 */
export const q = (value) => JSON.stringify(String(value))
  .replace(/[\x7f-\x9f\u{2028}\u{2029}\u{feff}\u{fffe}\u{ffff}]/gu, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)

/**
 * 渲染配置补丁。只插入新行，不改 DSH 原有的任何一行（原因见 README.md「补丁怎么写」）。
 * @param {{ skills: object[], servers: object[], mcpApps?: { rowId: string, allowedDomains: string[] } | null }} plan planImport 的结果
 * @param {{
 *   skillsDir: string,
 *   plugins: { name?: string, version?: string, dir: string }[],
 *   startupTimeoutMs?: number,
 *   mcpAppsEntry?: string,
 * }} context mcpAppsEntry：--mcp-apps 方式下 @jx/mcp-apps 宿主入口的地址（相对补丁文件所在目录，以 ./ 或 ../ 打头）
 */
export function renderPatch(plan, context) {
  const startupTimeoutMs = context.startupTimeoutMs ?? 20000
  const lines = [
    `# 由 ${TOOL_NAME} 生成，不要手改；重新导入会整个覆盖这个文件。`,
    `# 来源插件：${commentText(context.plugins.map((p) => `${p.name ?? '?'} ${p.version ?? '?'}`).join('、'), 400)}`,
    '# 只插入新行，不改 DSH 原有的行，原有配置都保留。用法：JX_EXTRA_PATCHES=<本文件> apps/web/start.sh',
  ]
  const rows = []
  if (plan.skills.length > 0) {
    rows.push(
      `    # 技能：${commentText(plan.skills.map((skill) => skill.name).join('、'), 400)}。另开一个只看导入目录的技能来源，挂在全局层，所有预设都看得到`,
      '    - id: imported-skills',
      "      name: '@deepseek-ai/dsh-skill-filesystem'",
      '      config:',
      '        providerName: imported-plugins',
      '        includeDefaultRoots: false',
      '        customSkillDirs:',
      `          - ${q(context.skillsDir)}`,
    )
  }
  if (plan.mcpApps != null && plan.servers.length > 0) {
    if (typeof context.mcpAppsEntry !== 'string' || !/^\.\.?\//.test(context.mcpAppsEntry)) {
      throw new Error('renderPatch：--mcp-apps 方式要给 mcpAppsEntry（相对补丁文件的地址，以 ./ 或 ../ 打头）')
    }
    rows.push(
      `    # 远程服务交给 @jx/mcp-apps 登记：${commentText(plan.servers.map((row) => `${row.serverName}（插件 ${row.plugin}${row.urlOverridden ? '，地址由 --url 覆盖' : ''}）`).join('、'), 400)}。`,
      '    # 它替这些服务向 DSH 登记，再替界面另建一条连接；allowedDomains 是界面能从哪些外部地址加载内容和连接',
      `    - id: ${plan.mcpApps.rowId}`,
      `      name: ${q(context.mcpAppsEntry)}`,
      '      config:',
      '        servers:',
    )
    for (const row of plan.servers) {
      rows.push(`          ${q(row.serverName)}:`, `            url: ${q(row.url)}`)
      const headers = Object.entries(row.headers)
      if (headers.length > 0) {
        rows.push('            headers:')
        for (const [name, value] of headers) rows.push(`              ${q(name)}: ${q(value)}`)
      }
      rows.push(`            startupTimeoutMs: ${startupTimeoutMs}`)
      if (row.appToolAllow.length > 0) rows.push(`            appToolAllow: [${row.appToolAllow.map(q).join(', ')}]`)
      if (row.appToolDeny.length > 0) rows.push(`            appToolDeny: [${row.appToolDeny.map(q).join(', ')}]`)
    }
    rows.push(`        allowedDomains: [${plan.mcpApps.allowedDomains.map(q).join(', ')}]`)
    if (plan.mcpApps.allowedFrameDomains.length > 0) rows.push(`        allowedFrameDomains: [${plan.mcpApps.allowedFrameDomains.map(q).join(', ')}]`)
    if (plan.mcpApps.allowedBaseUriDomains.length > 0) rows.push(`        allowedBaseUriDomains: [${plan.mcpApps.allowedBaseUriDomains.map(q).join(', ')}]`)
  }
  for (const row of plan.mcpApps == null ? plan.servers : []) {
    if (!SERVER_NAME.test(row.serverName) || PROTO_KEYS.has(row.serverName)) throw new Error(`renderPatch：非法服务名 ${shown(row.serverName, 60)}`)
    rows.push(`    # 远程服务 ${commentText(row.serverName)}：来自插件 ${commentText(row.plugin)}${row.urlOverridden ? '，地址由 --url 覆盖' : ''}`)
    rows.push(`    - id: ${row.id}`, "      name: '@deepseek-ai/dsh-mcp-client'")
    if (row.credentialRef !== undefined) rows.push('      inject:', '        - credentials')
    rows.push(
      '      config:',
      `        serverName: ${q(row.serverName)}`,
      '        transport: streamable-http',
      `        url: ${q(row.url)}`,
    )
    const headers = Object.entries(row.headers)
    if (headers.length > 0) {
      rows.push('        headers:')
      for (const [name, value] of headers) rows.push(`          ${q(name)}: ${q(value)}`)
    }
    if (row.credentialRef !== undefined) rows.push('        expandTemplates: true')
    rows.push(`        startupTimeoutMs: ${startupTimeoutMs}`)
  }
  for (const row of plan.stdio ?? []) {
    if (!SERVER_NAME.test(row.serverName) || PROTO_KEYS.has(row.serverName)) throw new Error(`renderPatch：非法服务名 ${shown(row.serverName, 60)}`)
    if (typeof context.pluginsDir !== 'string' || !isAbsolute(context.pluginsDir)) throw new Error('renderPatch：有本机服务时要给 pluginsDir（绝对路径）')
    const config = stdioConfig(row, context.pluginsDir)
    rows.push(`    # 本机服务 ${commentText(row.serverName)}：来自插件 ${commentText(row.plugin)}，用 --stdio 放行；DSH 起成子进程，经标准输入输出说话，不开端口`)
    rows.push(`    - id: ${row.id}`, "      name: '@deepseek-ai/dsh-mcp-client'")
    rows.push(
      '      config:',
      `        serverName: ${q(row.serverName)}`,
      '        transport: stdio',
      `        command: ${q(config.command)}`,
      `        args: [${config.args.map(q).join(', ')}]`,
    )
    const env = Object.entries(config.env)
    if (env.length > 0) {
      rows.push('        env:')
      for (const [name, value] of env) rows.push(`          ${q(name)}: ${q(value)}`)
    }
    rows.push(`        cwd: ${q(config.cwd)}`, `        startupTimeoutMs: ${startupTimeoutMs}`)
  }
  if (rows.length === 0) return `${lines.join('\n')}\n# 没有可导入的技能和远程服务。\n[]\n`
  return `${lines.join('\n')}\n- insert:\n${rows.join('\n')}\n`
}

/**
 * 补丁读回来以后应当是的结构：和 renderPatch 用同一份计划，逐项写成对象。
 * @param {Parameters<typeof renderPatch>[0]} plan
 * @param {Parameters<typeof renderPatch>[1]} context
 */
export function expectedPatch(plan, context) {
  const startupTimeoutMs = context.startupTimeoutMs ?? 20000
  const rows = []
  if (plan.skills.length > 0) {
    rows.push({
      id: 'imported-skills',
      name: '@deepseek-ai/dsh-skill-filesystem',
      config: { providerName: 'imported-plugins', includeDefaultRoots: false, customSkillDirs: [context.skillsDir] },
    })
  }
  if (plan.mcpApps != null && plan.servers.length > 0) {
    const servers = {}
    for (const row of plan.servers) {
      servers[row.serverName] = {
        url: row.url,
        ...(Object.keys(row.headers).length > 0 ? { headers: { ...row.headers } } : {}),
        startupTimeoutMs,
        ...(row.appToolAllow.length > 0 ? { appToolAllow: [...row.appToolAllow] } : {}),
        ...(row.appToolDeny.length > 0 ? { appToolDeny: [...row.appToolDeny] } : {}),
      }
    }
    rows.push({
      id: plan.mcpApps.rowId,
      name: context.mcpAppsEntry,
      config: {
        servers,
        allowedDomains: [...plan.mcpApps.allowedDomains],
        ...(plan.mcpApps.allowedFrameDomains.length > 0 ? { allowedFrameDomains: [...plan.mcpApps.allowedFrameDomains] } : {}),
        ...(plan.mcpApps.allowedBaseUriDomains.length > 0 ? { allowedBaseUriDomains: [...plan.mcpApps.allowedBaseUriDomains] } : {}),
      },
    })
  }
  for (const row of plan.mcpApps == null ? plan.servers : []) {
    rows.push({
      id: row.id,
      name: '@deepseek-ai/dsh-mcp-client',
      ...(row.credentialRef !== undefined ? { inject: ['credentials'] } : {}),
      config: {
        serverName: row.serverName,
        transport: 'streamable-http',
        url: row.url,
        ...(Object.keys(row.headers).length > 0 ? { headers: { ...row.headers } } : {}),
        ...(row.credentialRef !== undefined ? { expandTemplates: true } : {}),
        startupTimeoutMs,
      },
    })
  }
  for (const row of plan.stdio ?? []) {
    const config = stdioConfig(row, context.pluginsDir)
    rows.push({
      id: row.id,
      name: '@deepseek-ai/dsh-mcp-client',
      config: {
        serverName: row.serverName,
        transport: 'stdio',
        command: config.command,
        args: config.args,
        ...(Object.keys(config.env).length > 0 ? { env: config.env } : {}),
        cwd: config.cwd,
        startupTimeoutMs,
      },
    })
  }
  return rows.length === 0 ? [] : [{ insert: rows }]
}

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * DSH 读补丁用的 YAML 解析器和方言：发行目录里 @deepseek-ai/dsh-app-boot 依赖的 js-yaml，
 * JSON_SCHEMA 加上 `!!js` 标签（DSH 把它当成要求值的表达式；这里只读成 { __jsExpr }，不求值）。
 * @returns {{ load(text: string): unknown }}
 */
export function loadDshYaml() {
  let yaml
  try {
    yaml = createRequire(join(REPO_ROOT, 'distribution', 'node_modules', '@deepseek-ai', 'dsh-app-boot', 'package.json'))('js-yaml')
  } catch {
    throw new Error('找不到 DSH 读补丁用的 YAML 解析器（发行目录还没装依赖：cd distribution && npm ci --ignore-scripts）')
  }
  const jsExpr = new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', resolve: (data) => typeof data === 'string', construct: (data) => ({ __jsExpr: data }) })
  const schema = yaml.JSON_SCHEMA.extend(jsExpr)
  return { load: (text) => yaml.load(text, { schema }) }
}

/**
 * 结构自检：用 DSH 的 YAML 解析器把渲染好的补丁读回来，和计划逐项比（插入的行的 id 集合、每行的 name 和 transport、
 * 整个结构）。对不上就抛错，调用方不落盘。
 * @param {string} text renderPatch 的结果
 * @param {Parameters<typeof renderPatch>[0]} plan
 * @param {Parameters<typeof renderPatch>[1]} context
 * @param {{ load(text: string): unknown }} [yaml] 解析器，缺省用 loadDshYaml()
 */
export function verifyPatch(text, plan, context, yaml = loadDshYaml()) {
  let parsed
  try {
    parsed = yaml.load(text)
  } catch (error) {
    throw new Error(`补丁自检没过：DSH 的 YAML 解析器读不了生成的补丁（${commentText(error?.message ?? error, 200)}）`)
  }
  const expected = expectedPatch(plan, context)
  const rowsOf = (value) => (Array.isArray(value) ? value.flatMap((entry) => (Array.isArray(entry?.insert) ? entry.insert : [])) : [])
  const describe = (rows) => rows.map((row) => `${row?.id}:${row?.name}${row?.config?.transport === undefined ? '' : `:${row.config.transport}`}`).sort().join(', ')
  const got = describe(rowsOf(parsed))
  const want = describe(rowsOf(expected))
  if (got !== want) throw new Error(`补丁自检没过：读回来的行（${commentText(got, 300)}）和计划（${commentText(want, 300)}）不一致`)
  if (!isDeepStrictEqual(parsed, expected)) throw new Error('补丁自检没过：读回来的结构和计划不一致')
  return parsed
}

/**
 * 机器可读的导入报告。
 * @param {ReturnType<typeof readPlugin>[]} plugins
 * @param {ReturnType<typeof planImport>} plan
 * @param {{ outDir: string, ok: boolean, cwd?: string, mcpAppsPackage?: string }} context
 */
export function buildReport(plugins, plan, context) {
  const display = (path) => {
    const rel = relative(context.cwd ?? process.cwd(), path)
    return rel === '' ? '.' : rel.startsWith('..') ? path : rel
  }
  return {
    tool: TOOL_NAME,
    generatedAt: new Date().toISOString(),
    ok: context.ok,
    outDir: context.outDir,
    patch: context.ok ? PATCH_FILE : null,
    skillsDir: context.ok && plan.skills.length > 0 ? SKILLS_DIR : null,
    mode: plan.mcpApps == null ? 'dsh-mcp-client' : 'mcp-apps',
    mcpApps: plan.mcpApps == null ? null : {
      rowId: plan.servers.length > 0 ? plan.mcpApps.rowId : null,
      package: context.mcpAppsPackage === undefined ? null : display(context.mcpAppsPackage),
      allowedDomains: plan.mcpApps.allowedDomains,
      allowedFrameDomains: plan.mcpApps.allowedFrameDomains,
      allowedBaseUriDomains: plan.mcpApps.allowedBaseUriDomains,
    },
    plugins: plugins.map((plugin) => ({
      dir: display(plugin.dir),
      name: plugin.name ?? null,
      displayName: typeof plugin.manifest?.displayName === 'string' ? plugin.manifest.displayName : null,
      version: typeof plugin.manifest?.version === 'string' ? plugin.manifest.version : null,
      skills: plugin.skills.map((skill) => ({ name: skill.name, from: skill.from, to: `${SKILLS_DIR}/${skill.name}`, files: skill.files })),
      servers: plan.servers
        .filter((row) => row.plugin === (plugin.name ?? plugin.dir))
        .map((row) => ({
          name: row.serverName,
          rowId: row.id,
          transport: 'streamable-http',
          url: row.url,
          urlOverridden: row.urlOverridden,
          credentialRef: row.credentialRef ?? null,
          headers: Object.keys(row.headers),
          ...(plan.mcpApps == null ? {} : { appToolAllow: row.appToolAllow, appToolDeny: row.appToolDeny }),
        })),
      stdioServers: (plan.stdio ?? [])
        .filter((row) => row.plugin === (plugin.name ?? plugin.dir))
        .map((row) => ({ name: row.serverName, rowId: row.id, transport: 'stdio', command: row.command, args: row.args, env: { ...row.env } })),
      copiedTo: context.ok && (plan.copies ?? []).some((copy) => copy.plugin === plugin.name) ? `${PLUGINS_DIR}/${plugin.name}` : null,
      skipped: plugin.skipped,
      warnings: plugin.warnings,
      errors: plugin.errors,
    })),
    errors: plan.errors,
    warnings: plan.warnings,
  }
}

/**
 * 不跟进符号链接地复制普通文件，防扫描与复制之间的符号链接替换（TOCTOU）。
 * @param {string} src 源路径。
 * @param {string} dst 目标路径（必须不存在）。
 */
function copyRegularNoFollow(src, dst) {
  const inFd = openSync(src, constants.O_RDONLY | constants.O_NOFOLLOW | (constants.O_NONBLOCK ?? 0))
  let outFd
  try {
    const stat = fstatSync(inFd)
    if (!stat.isFile()) throw new Error(`拒绝复制非普通文件：${shown(src, 120)}`)
    if (stat.size > PLUGIN_COPY_LIMIT.bytes) throw new Error(`单个文件超过 ${PLUGIN_COPY_LIMIT.bytes / 1024 / 1024} MiB 上限`)
    outFd = openSync(dst, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, stat.mode & 0o666)
    const buf = Buffer.allocUnsafe(64 * 1024)
    let copied = 0
    for (;;) {
      const n = readSync(inFd, buf, 0, buf.length, null)
      if (n === 0) break
      copied += n
      if (copied > PLUGIN_COPY_LIMIT.bytes) throw new Error(`文件读取超过 ${PLUGIN_COPY_LIMIT.bytes / 1024 / 1024} MiB 上限`)
      let offset = 0
      while (offset < n) offset += writeSync(outFd, buf, offset, n - offset)
    }
  } finally {
    if (outFd !== undefined) closeSync(outFd)
    closeSync(inFd)
  }
}

/** 把技能目录原样复制到输出目录：含参考文件，跳过符号链接（readPlugin 已把它们记进「跳过」）。 */
export function copySkills(plan, skillsDir) {
  for (const skill of plan.skills) {
    const target = join(skillsDir, skill.name)
    mkdirSync(target, { recursive: true })
    for (const file of skill.files) {
      const to = join(target, file)
      mkdirSync(dirname(to), { recursive: true })
      copyRegularNoFollow(join(skill.source, file), to)
    }
  }
}

/** 把放行了本机服务的插件目录复制到输出目录的 plugins/<插件名>/ 下（只复制 scanPluginTree 列出的文件）。 */
export function copyPlugins(plan, pluginsDir) {
  const staging = mkdtempSync(join(dirname(pluginsDir), '.jx-import-'))
  try {
    const files = Object.create(null)
    for (const copy of plan.copies ?? []) {
      for (const file of copy.files) {
        const name = posix.join(copy.plugin, file)
        const to = join(staging, name)
        mkdirSync(dirname(to), { recursive: true })
        copyRegularNoFollow(join(copy.source, ...file.split('/')), to)
        files[name] = { size: statSync(to).size, hash: digest(to) }
      }
    }
    writeFileSync(join(staging, PLUGINS_MARKER), JSON.stringify({ format: PLUGINS_FORMAT, files }), { flag: 'wx' })
    renameSync(staging, pluginsDir)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}
