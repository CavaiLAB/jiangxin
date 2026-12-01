/**
 * @jx/hello-plugin 的浏览器一半：跑在 DSH 的客户端里，在侧栏加一个入口，点开是主区域里的一整页。
 *
 * 用的是 DSH 给整页功能（「插件」「自动化任务」）用的那一对插槽：
 *   - sidebar.panellist  侧栏上的入口：图标加名字；
 *   - main               点了入口以后主区域显示的页面。
 * 两处靠同一个面板 id 对上。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import { IconListPenOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { API, type ApiError, type Handover, type HandoverList, type NewHandover } from '../shared/protocol.ts'
import { HandoverPage, type HandoverInjected, type Result } from './HandoverPage.tsx'
import { NS, en, zh } from './locales.ts'

/** Cordis 插件名，和宿主一半的一样。 */
export const name = 'jx-hello-plugin'

/** 用到的服务：插槽（往界面上挂东西）、语言（词典）。 */
export const inject = ['slots', 'locale']

/** 面板 id：侧栏入口和主区域的页面靠它对上。 */
const PANEL_ID = 'jx-hello-plugin' as MainPanelId

/** 侧栏里的位置：DSH 自带的「插件」是 0、「自动化任务」是 10，数字大的排在后面。 */
const PANEL_ORDER = 30

/** 侧栏入口的图标。名字由侧栏自己显示，这里只画图标。 */
function SidebarIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconListPenOutlineRegular size={size} />
}

/**
 * 接口的完整地址：相对于当前页面去拼（去掉开头的斜杠）。页面可能挂在反向代理的某个路径前缀下，
 * 写死 /api/… 就找错地方了。
 */
function apiUrl(path: string): string {
  return new URL(path.slice(1), document.baseURI).href
}

/** 宿主回的是不是约定的错误格式。 */
function isApiError(value: unknown): value is ApiError {
  const error = (value as ApiError | null | undefined)?.error
  return typeof error === 'object' && error !== null && typeof error.message === 'string'
}

/**
 * 调宿主一半的接口。失败不抛出去，转成一句能给人看的话。
 * @param init fetch 的参数：方法、请求体等。
 * @returns 宿主回的 JSON，或者失败的原因。
 */
async function call(init: RequestInit = {}): Promise<Result<unknown>> {
  try {
    const response = await fetch(apiUrl(API.handovers), {
      ...init,
      // 登录凭据在同源的 Cookie 里，DSH 靠它认人。
      credentials: 'same-origin',
    })
    const body: unknown = await response.json().catch(() => undefined)
    if (!response.ok) return { ok: false, message: isApiError(body) ? body.error.message : `HTTP ${response.status}` }
    return { ok: true, value: body }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/** 交给页面的两个函数：列出与新增。 */
const injected: HandoverInjected = {
  async list() {
    const result = await call()
    if (!result.ok) return result
    const items = (result.value as HandoverList | undefined)?.items
    return Array.isArray(items) ? { ok: true, value: items } : { ok: false, message: '宿主回的数据格式不对' }
  },
  async add(input: NewHandover) {
    const result = await call({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
    return result.ok ? { ok: true, value: result.value as Handover } : result
  },
}

/**
 * DSH 加载插件时调用：注册词典，挂上侧栏入口和页面。
 * @param ctx 浏览器端的插件上下文，带着 inject 里要的 slots、locale 服务。
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'jx-hello-plugin: dictionaries')
  const t = ctx.locale.bind(NS)

  // 入口和页面是一对，放在一个生成器里一起挂：其中一个挂不上，另一个也不留。
  ctx.slots.inject('main', () => ctx.slots.inject('sidebar.panellist', function* () {
    yield ctx.slots.register({
      name: 'main', key: PANEL_ID, locale: NS,
      inject: (): HandoverInjected => injected,
    }, HandoverPage)
    yield ctx.slots.register({
      name: 'sidebar.panellist', id: PANEL_ID, order: PANEL_ORDER, locale: NS,
      label: () => t('panel'),
    }, SidebarIcon)
  }))
}
