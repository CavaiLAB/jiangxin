/**
 * 从服务的工具列表里读出界面相关的信息（纯函数，不碰网络）。
 *
 * - 带界面的工具：`_meta.ui.resourceUri`（新写法）或 `_meta["ui/resourceUri"]`（旧写法），值以 `ui://` 开头。
 * - visibility：`_meta.ui.visibility`。写了数组就只认数组里合格的值，所以空数组表示谁都不给（模型看不到，界面也调不了）。
 *   没写时对模型按规范的缺省给（模型看得到）。
 * - 只给界面调用的工具（visibility 里没有 model）要从模型的工具列表里去掉。
 * - 界面能调哪些工具，比规范的缺省严（界面代调工具不经过 DSH 的审批）：只有声明成只给界面的（visibility 有 app、
 *   没有 model）缺省放行；同时给模型和界面的、没声明的，要在这个服务的 appToolAllow 里点了名才放行；
 *   声明了却不含 app 的，点名也不放行；appToolDeny 最优先。
 * - 名字有歧义的工具（见 tool-names.ts 的 isAmbiguousToolName）不当界面用：不显示界面、不截结果。
 */
import { RESOURCE_URI_META_KEY } from '../shared/mcp-apps.ts'
import { isAmbiguousToolName, publicToolName } from './tool-names.ts'

/** 工具列表里的一项（只取用到的字段）。 */
export interface ListedTool {
  name: string
  title?: string
  description?: string
  inputSchema?: Record<string, unknown>
  _meta?: Record<string, unknown>
}

export type Visibility = 'model' | 'app'

/** 一个工具的界面信息。 */
export interface ToolUiInfo {
  /** 界面资源地址；不带界面时为 undefined。 */
  resourceUri?: string
  /** 生效的 visibility：声明了就是声明的（只留合格的值），没声明是 ["model", "app"]。 */
  visibility: Visibility[]
  /** 工具自己有没有声明 visibility（`_meta.ui.visibility` 是数组）。 */
  declared: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 界面资源地址：以 ui:// 开头，长度有上限，不含空白和控制字符。 */
export function isUiResourceUri(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 2048 && value.startsWith('ui://') && !/[\s\u0000-\u001f\u007f]/.test(value)
}

/** 读一个工具的界面信息。 */
export function toolUiInfo(tool: ListedTool): ToolUiInfo {
  const meta = isRecord(tool._meta) ? tool._meta : {}
  const ui = isRecord(meta.ui) ? meta.ui : {}
  const nested = ui.resourceUri
  const flat = meta[RESOURCE_URI_META_KEY]
  const resourceUri = isUiResourceUri(nested) ? nested : isUiResourceUri(flat) ? flat : undefined
  const declared = Array.isArray(ui.visibility)
  let visibility: Visibility[] = ['model', 'app']
  if (Array.isArray(ui.visibility)) {
    visibility = [...new Set(ui.visibility.filter((value): value is Visibility => value === 'model' || value === 'app'))]
  }
  return resourceUri === undefined ? { visibility, declared } : { resourceUri, visibility, declared }
}

/** 一个带界面、由模型调用的工具。 */
export interface ViewTool {
  /** DSH 里的工具名。 */
  toolName: string
  /** 服务自己的工具名。 */
  tool: string
  resourceUri: string
  toolInfo: { name: string; title?: string; description?: string; inputSchema: Record<string, unknown> }
}

/** 一个服务的工具目录。 */
export interface ServerCatalog {
  /** 带界面、模型能调的工具，按 DSH 里的工具名索引。 */
  views: Map<string, ViewTool>
  /** 界面能调的工具（服务自己的名字）。 */
  appCallable: Set<string>
  /** 服务列出的全部工具（服务自己的名字）。 */
  listed: Set<string>
  /** 服务列出的全部工具（DSH 里的名字）。DSH 登记了、这里却没有的工具，说明目录还没跟上，一律先不给模型。 */
  listedPublic: Set<string>
  /** 要从模型的工具列表里去掉的工具（DSH 里的名字）。 */
  modelHidden: Set<string>
  /** 界面资源地址（去重），预读界面资源时用。 */
  resourceUris: Set<string>
  /** 带界面、但名字有歧义而不当界面用的工具（DSH 里的名字）。 */
  ambiguous: string[]
  /** 带界面、但界面资源超出预读上限而不当界面用的工具（DSH 里的名字）。 */
  overLimit: string[]
}

/** 建目录时用到的这个服务的配置。 */
export interface CatalogPolicy {
  /** 放行名单：同时给模型和界面的、没声明 visibility 的工具，点了名才让界面调用（服务自己的名字）。 */
  appToolAllow: readonly string[]
  /** 禁止名单：界面一律调不动的工具（服务自己的名字）。 */
  appToolDeny: readonly string[]
  /** 最多预读多少个界面资源（不同的地址）。 */
  maxViewResources: number
}

/**
 * 界面能不能调这个工具：禁止名单最优先；声明了却不含 app 的不放行；声明成只给界面的（有 app、没有 model）放行；
 * 其余（同时给模型和界面的、没声明的）看放行名单。
 */
export function isAppCallable(name: string, info: ToolUiInfo, policy: Pick<CatalogPolicy, 'appToolAllow' | 'appToolDeny'>): boolean {
  if (policy.appToolDeny.includes(name)) return false
  if (info.declared && !info.visibility.includes('app')) return false
  if (info.declared && !info.visibility.includes('model')) return true
  return policy.appToolAllow.includes(name)
}

/**
 * 按服务的工具列表建目录。
 * @param serverName 服务名。
 * @param tools tools/list 的结果。
 * @param policy 这个服务的放行名单、禁止名单和预读上限。
 */
export function buildServerCatalog(serverName: string, tools: readonly ListedTool[], policy: CatalogPolicy): ServerCatalog {
  const catalog: ServerCatalog = {
    views: new Map(), appCallable: new Set(), listed: new Set(), listedPublic: new Set(), modelHidden: new Set(), resourceUris: new Set(),
    ambiguous: [], overLimit: [],
  }
  for (const tool of tools) {
    if (typeof tool?.name !== 'string' || tool.name === '') continue
    catalog.listed.add(tool.name)
    const info = toolUiInfo(tool)
    const toolName = publicToolName(serverName, tool.name)
    catalog.listedPublic.add(toolName)
    if (!info.visibility.includes('model')) catalog.modelHidden.add(toolName)
    if (isAppCallable(tool.name, info, policy)) catalog.appCallable.add(tool.name)
    if (info.resourceUri !== undefined && info.visibility.includes('model')) {
      if (isAmbiguousToolName(serverName, toolName)) {
        catalog.ambiguous.push(toolName)
        continue
      }
      if (!catalog.resourceUris.has(info.resourceUri) && catalog.resourceUris.size >= policy.maxViewResources) {
        catalog.overLimit.push(toolName)
        continue
      }
      catalog.resourceUris.add(info.resourceUri)
      catalog.views.set(toolName, {
        toolName,
        tool: tool.name,
        resourceUri: info.resourceUri,
        toolInfo: {
          name: tool.name,
          ...(typeof tool.title === 'string' ? { title: tool.title } : {}),
          ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
          inputSchema: isRecord(tool.inputSchema) ? tool.inputSchema : { type: 'object' },
        },
      })
    }
  }
  return catalog
}
