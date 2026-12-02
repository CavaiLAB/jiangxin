/**
 * 宿主上下文（hostContext）的拼法：纯函数，不碰 DOM。取值（深浅色、视觉变量、语言等）由浏览器一半读好传进来。
 */

/** 规范里的视觉变量名 → DSH 的视觉变量名。界面愿意的话可以跟着宿主的样子走。 */
export const STYLE_VARIABLES: ReadonlyArray<readonly [string, string]> = [
  ['--color-background-primary', '--dsw-alias-bg-base'],
  ['--color-text-primary', '--dsw-alias-label-primary'],
  ['--color-text-secondary', '--dsw-alias-label-secondary'],
  ['--color-border-primary', '--dsw-alias-border-l3'],
  ['--border-radius-md', '--dsw-radius-md'],
]

/** 浏览器里读到的环境。 */
export interface HostEnvironment {
  theme: 'light' | 'dark'
  /** 规范里的视觉变量名 → 值（只放读到的）。 */
  variables: Record<string, string>
  locale: string
  timeZone: string
  touch: boolean
  hover: boolean
}

/**
 * 握手时给界面的完整上下文。
 * @param env 浏览器里读到的环境。
 * @param input.toolInfo 产生这个界面的工具的定义（给界面看的部分）。
 * @param input.width 容器宽度。
 * @param input.maxHeight 高度上限。
 */
export function buildHostContext(
  env: HostEnvironment,
  input: { toolInfo?: Record<string, unknown> | undefined; width: number; maxHeight: number },
): Record<string, unknown> {
  return {
    theme: env.theme,
    styles: { variables: env.variables },
    displayMode: 'inline',
    availableDisplayModes: ['inline'],
    containerDimensions: { width: Math.max(0, Math.round(input.width)), maxHeight: input.maxHeight },
    locale: env.locale,
    timeZone: env.timeZone,
    userAgent: 'jx-mcp-apps/0.1.0',
    platform: 'web',
    deviceCapabilities: { touch: env.touch, hover: env.hover },
    ...(input.toolInfo === undefined ? {} : { toolInfo: { tool: input.toolInfo } }),
  }
}
