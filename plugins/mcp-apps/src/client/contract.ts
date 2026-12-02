/**
 * 浏览器一半用到的 DSH 插槽契约（类型声明，DSH 0.2.2-rc.5）。
 *
 * `tool.call.toolview` 由 @deepseek-ai/dsh-client-ui-tool 声明（src/client/contract/slots.ts）：
 * 按工具的完整名字分格，注册了的格整个替换那一条工具调用的视图，没注册的用通用行。
 * 那个包不在 pnpm 的统一版本表里，它的类型又连带十几个 DSH 包，所以这里只把用到的部分合并进 SlotMap；
 * 运行时由 DSH 自己的插槽提供。升级 DSH 时要对着那个文件核一遍。
 */
import type { PreparingToolCall, StartedToolCall, ToolResultNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { McpAppsKey } from './locales.ts'

/** 三个阶段的数据：preparing（模型还在写入参）、start（入参写完、在执行）、result（有结果了）。 */
export type ToolCallPhaseProps =
  | { readonly phase: 'preparing'; readonly block: PreparingToolCall }
  | { readonly phase: 'start'; readonly block: StartedToolCall }
  | { readonly phase: 'result'; readonly block: ToolResultNode }

/** 插槽传给工具视图的数据（只列用到的）。 */
export type ToolViewOwnerProps = {
  /** 调用编号，各阶段不变。 */
  callId: string
  /** 工具的完整名字（也是分格的键）。 */
  toolName: string
  /** 这条调用所在的会话（会话作用域插槽的标准属性，dsh-client-ui-session 的 SessionStandardProps）。 */
  sessionId: string
} & ToolCallPhaseProps

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'tool.call.toolview': {
      kind: 'keyed'
      scope: 'session'
      owner: ToolViewOwnerProps
    }
  }
  interface LocaleNamespaceMap {
    'jx.mcpApps': McpAppsKey
  }
}
