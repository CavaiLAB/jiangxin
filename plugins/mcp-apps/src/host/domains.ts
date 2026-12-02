/**
 * 外部域名：校验、和允许名单求交集、拼 Content-Security-Policy 响应头。
 *
 * 服务端声明的域名要拼进响应头，所以先按白名单式的格式严格校验：
 * 只认 `协议://主机[:端口]`，协议是 https、http、wss、ws，主机可以带一个开头的 `*.`；
 * 不能有路径、查询、片段、空白、引号、分号、逗号。不合格的一律丢掉、记下来，绝不拼进去。
 * 允许名单按类别分：allowedDomains 只管资源（resourceDomains）和连接（connectDomains）两类，
 * frame（frameDomains）和 base-uri（baseUriDomains）各用单独的名单，缺省都是空的，不跟着 allowedDomains 一起放开。
 * 名单按同样的规则校验，交集按规范化以后的字面相等算，不做通配展开：
 * 名单里写 `https://*.example.com` 只放开服务端同样写了 `https://*.example.com` 的声明。
 */
import { emptyCsp, type ResourceCsp } from '../shared/mcp-apps.ts'

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
const ORIGIN = new RegExp(`^(https|http|wss|ws)://(\\*\\.)?(${LABEL}(?:\\.${LABEL})*)(?::(\\d{1,5}))?$`)

/** CSP 里四类域名的字段名。 */
export const CSP_FIELDS = ['connectDomains', 'resourceDomains', 'frameDomains', 'baseUriDomains'] as const

/**
 * 规范化一个域名：转小写、去掉结尾的一个斜杠，再按格式校验。
 * @param value 服务端声明或配置里写的值。
 * @returns 合格时返回规范化以后的写法，否则 undefined。
 */
export function normalizeOrigin(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > 255) return undefined
  const lowered = value.toLowerCase()
  const candidate = lowered.endsWith('/') ? lowered.slice(0, -1) : lowered
  const match = ORIGIN.exec(candidate)
  if (match === null) return undefined
  const port = match[4]
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) return undefined
  return candidate
}

/** 界面资源 `_meta.ui` 里这个插件读的部分。 */
export interface UiResourceMeta {
  /** 合格的域名声明。 */
  csp: ResourceCsp
  /** 不合格、被丢掉的声明（只用于提示和日志）。 */
  invalid: string[]
  /** 界面是否希望宿主画边框；没声明时为 undefined。 */
  prefersBorder?: boolean
  /** 界面请求的浏览器权限名（camera、microphone、geolocation、clipboardWrite）。这一轮一概不给，只记下来。 */
  permissions: string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * 读界面资源的 `_meta.ui`。
 * @param meta 资源内容项（或 resources/list 里那一项）的 `_meta`。
 */
export function parseUiResourceMeta(meta: unknown): UiResourceMeta {
  const out: UiResourceMeta = { csp: emptyCsp(), invalid: [], permissions: [] }
  const ui = isRecord(meta) ? meta.ui : undefined
  if (!isRecord(ui)) return out
  const csp = ui.csp
  if (isRecord(csp)) {
    for (const field of CSP_FIELDS) {
      const declared = csp[field]
      if (declared === undefined) continue
      if (!Array.isArray(declared)) {
        out.invalid.push(`${field}: 不是数组`)
        continue
      }
      for (const value of declared) {
        const origin = normalizeOrigin(value)
        if (origin === undefined) out.invalid.push(`${field}: ${String(value).slice(0, 80)}`)
        else if (!out.csp[field].includes(origin)) out.csp[field].push(origin)
      }
    }
  }
  if (typeof ui.prefersBorder === 'boolean') out.prefersBorder = ui.prefersBorder
  if (isRecord(ui.permissions)) out.permissions = Object.keys(ui.permissions).filter(key => /^[A-Za-z]{1,40}$/.test(key))
  return out
}

/** 允许名单，按类别（都已校验、已规范化）。 */
export interface DomainAllowlist {
  /** allowedDomains：管 resourceDomains 和 connectDomains。 */
  domains: readonly string[]
  /** allowedFrameDomains：管 frameDomains。 */
  frameDomains: readonly string[]
  /** allowedBaseUriDomains：管 baseUriDomains。 */
  baseUriDomains: readonly string[]
}

/** 空的允许名单：什么都不放开。 */
export function emptyAllowlist(): DomainAllowlist {
  return { domains: [], frameDomains: [], baseUriDomains: [] }
}

/** 每一类声明由哪个名单管。 */
const ALLOWLIST_OF: Record<(typeof CSP_FIELDS)[number], keyof DomainAllowlist> = {
  connectDomains: 'domains',
  resourceDomains: 'domains',
  frameDomains: 'frameDomains',
  baseUriDomains: 'baseUriDomains',
}

/** 声明的域名与允许名单求交集以后的结果。 */
export interface EffectiveCsp {
  /** 实际放开的域名。 */
  effective: ResourceCsp
  /** 声明了、但管这一类的名单里没有的域名（去重、排序）。 */
  missing: string[]
}

/**
 * 求交集：每一类声明只和管它的那个名单比。
 * @param declared 界面资源声明的域名（已校验）。
 * @param allowlist 允许名单（已校验、已规范化）。
 */
export function intersectCsp(declared: ResourceCsp, allowlist: DomainAllowlist): EffectiveCsp {
  const effective = emptyCsp()
  const missing = new Set<string>()
  for (const field of CSP_FIELDS) {
    const allowed = new Set(allowlist[ALLOWLIST_OF[field]])
    for (const origin of declared[field]) {
      if (allowed.has(origin)) effective[field].push(origin)
      else missing.add(origin)
    }
  }
  return { effective, missing: [...missing].sort() }
}

/**
 * 拼响应头 Content-Security-Policy（代理页的响应头；放界面的内框是 srcdoc，继承代理页的这一套）。
 * - `sandbox allow-scripts`：文档落在不透明的源里，只许跑脚本，不许弹窗、提交表单、导航顶层、同源访问。
 * - `default-src 'none'`：缺省什么都不许。
 * - 绝不写 `'self'`：在不透明的文档里它仍然按文档地址的源（也就是 DSH 的源）去匹配。
 * - 脚本和样式要 `'unsafe-inline'`：界面资源是单个 HTML 文件，脚本内联在里面；代理页自己的脚本也是内联的。
 * - `frame-src`：没有放开的 frame 域名时是 `'none'`。它同时管内框往哪里导航：往外导航一律被拦下。
 * @param effective 交集以后实际放开的域名。
 */
export function buildCspHeader(effective: ResourceCsp): string {
  const list = (values: readonly string[], ...fixed: string[]): string => {
    const all = [...fixed, ...values]
    return all.length === 0 ? "'none'" : all.join(' ')
  }
  const resources = effective.resourceDomains
  const directives = [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src ${list(resources, "'unsafe-inline'")}`,
    `style-src ${list(resources, "'unsafe-inline'")}`,
    `img-src ${list(resources, 'data:', 'blob:')}`,
    `font-src ${list(resources, 'data:')}`,
    `media-src ${list(resources, 'data:', 'blob:')}`,
    `connect-src ${list(effective.connectDomains)}`,
    `frame-src ${list(effective.frameDomains)}`,
    `base-uri ${list(effective.baseUriDomains)}`,
    "object-src 'none'",
    "form-action 'none'",
  ]
  return directives.join('; ')
}

/**
 * 校验配置里的一个允许名单。
 * @param values 名单。
 * @param key 配置里的键名（写进错误信息）。
 * @returns 规范化以后的名单；有不合格的写法时抛错，错误里列出是哪几条。
 */
export function validateAllowlist(values: readonly string[], key = 'allowedDomains'): string[] {
  const out: string[] = []
  const bad: string[] = []
  for (const value of values) {
    const origin = normalizeOrigin(value)
    if (origin === undefined) bad.push(JSON.stringify(String(value).slice(0, 80)))
    else if (!out.includes(origin)) out.push(origin)
  }
  if (bad.length > 0) {
    throw new Error(`jx-mcp-apps：${key} 里这些写法不合格（只认 https://主机[:端口] 这类写法，不能带路径）：${bad.join('、')}`)
  }
  return out
}
