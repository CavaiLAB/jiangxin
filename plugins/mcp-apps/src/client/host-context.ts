/**
 * 宿主上下文（hostContext）里跟页面有关的部分：从页面上读深浅色、几个视觉变量、语言、时区、输入方式。
 * 拼法在 src/shared/host-context.ts（纯函数，单测直接跑）。
 */
import { STYLE_VARIABLES, buildHostContext } from '../shared/host-context.ts'
import type { HostContext } from './bridge.ts'

/** DSH 的深色模式：body 上有 data-ds-dark-theme。 */
export function currentTheme(): 'light' | 'dark' {
  return document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
}

/** 读几个 DSH 视觉变量，换成规范里的变量名。 */
export function styleVariables(): Record<string, string> {
  const computed = getComputedStyle(document.body)
  const out: Record<string, string> = {}
  for (const [key, source] of STYLE_VARIABLES) {
    const value = computed.getPropertyValue(source).trim()
    if (value !== '' && value.length <= 200) out[key] = value
  }
  const font = computed.fontFamily.trim()
  if (font !== '' && font.length <= 300) out['--font-sans'] = font
  return out
}

/**
 * 握手时给界面的完整上下文。
 * @param input.toolInfo 产生这个界面的工具的定义（给界面看的部分）。
 * @param input.width 容器宽度。
 * @param input.maxHeight 高度上限。
 */
export function initialHostContext(input: { toolInfo?: Record<string, unknown> | undefined; width: number; maxHeight: number }): HostContext {
  return buildHostContext({
    theme: currentTheme(),
    variables: styleVariables(),
    locale: document.documentElement.lang || navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    touch: navigator.maxTouchPoints > 0,
    hover: window.matchMedia('(hover: hover)').matches,
  }, input)
}

/**
 * 盯着深浅色的切换。
 * @returns 停止盯的函数。
 */
export function watchTheme(onChange: (theme: 'light' | 'dark') => void): () => void {
  let last = currentTheme()
  const observer = new MutationObserver(() => {
    const next = currentTheme()
    if (next === last) return
    last = next
    onChange(next)
  })
  observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  return () => observer.disconnect()
}
