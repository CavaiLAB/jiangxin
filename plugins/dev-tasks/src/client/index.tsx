/**
 * @jx/dev-tasks 的浏览器一半：侧栏入口「开发任务」，点开是主区域里的整页看板。
 *
 * 用 DSH 给整页功能（「插件」「自动化任务」）用的那一对插槽，两处靠同一个面板 id 对上：
 *   - sidebar.panellist  侧栏上的入口（order 30，排在「插件」0、「自动化任务」10、设备台账样板 20 后面）；
 *   - main               点了入口以后主区域显示的页面。
 *
 * 另外用到 DSH 的两个客户端服务，都是可选的（没有时页面照常，只是那个按钮退到别的做法）：
 *   - uiWorkspace.startSession(工作区 id, { prompt })：「交给 Agent」在仓库对应的工作区开新会话，提示词写进输入框；
 *   - remote.session.canOpenWorkspacePath / openWorkspacePath：「打开任务文件」在宿主上用系统默认的应用打开。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { RepoInfo } from '../core/model.ts'
import { createTasksApi } from './api.ts'
import type { DevTasksInjected, HandOff, Memory, OpenResult } from './common.ts'
import { DevTasksPage } from './DevTasksPage.tsx'
import { NS, en, zh } from './locales.ts'

/** Cordis 插件名，和宿主一半的一样。 */
export const name = 'jx-dev-tasks'

/** 用到的服务：插槽、语言。工作区与远程调用是可选的，见 apply 里的 ctx.inject。 */
export const inject = ['slots', 'locale']

/** 面板 id：侧栏入口和主区域的页面靠它对上。 */
const PANEL_ID = 'jx-dev-tasks' as MainPanelId

/** 侧栏里的位置。 */
const PANEL_ORDER = 30

/** 已完成一列最多显示几个。 */
const DONE_LIMIT = 10

/** 侧栏入口的图标。名字由侧栏自己显示，这里只画图标。 */
function SidebarIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconChecklistOutlineRegular size={size} />
}

/** 接口的完整地址：相对当前页面拼（去掉开头的斜杠），页面可能挂在某个路径前缀下。 */
function apiUrl(path: string): string {
  return new URL(path.slice(1), document.baseURI).href
}

/** DSH 的工作区导航里我们用到的那一个方法（dsh-client-ui-workspace 的 ctx.uiWorkspace）。 */
interface UiWorkspaceLike {
  startSession(workspaceId?: string, options?: { prompt?: string; whenDraftExists?: 'keep' | 'replace' | 'append' }): void
}

/** 远程结果的样子（dsh-api-remotes 的 RemoteResult）：成功时 ok 为 true。 */
interface RemoteResultLike<T> { ok: boolean; value?: T }

/** DSH 的会话远程接口里我们用到的两个方法（dsh-api-session-controller）。 */
interface SessionRemoteLike {
  canOpenWorkspacePath(): Promise<RemoteResultLike<boolean>>
  openWorkspacePath(request: { path: string }): Promise<RemoteResultLike<unknown>>
}

/** 浏览器里的记忆：localStorage，读写失败（隐私模式、被禁用）当没有。 */
const memory: Memory = {
  get: (key) => {
    try {
      return window.localStorage.getItem(key) ?? undefined
    } catch {
      return undefined
    }
  },
  set: (key, value) => {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // 记不住就算了：下次再问。
    }
  },
}

/** 复制文字：先用剪贴板接口，不行就退到隐藏的文本框加 execCommand。 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.append(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

/**
 * DSH 加载插件时调用：注册词典，挂上侧栏入口和页面。
 * @param ctx 浏览器端的插件上下文。
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'jx-dev-tasks: dictionaries')
  const t = ctx.locale.bind(NS)

  let uiWorkspace: UiWorkspaceLike | undefined
  ctx.inject(['uiWorkspace'], (scope) => {
    uiWorkspace = (scope as unknown as { uiWorkspace: UiWorkspaceLike }).uiWorkspace
    return () => { uiWorkspace = undefined }
  })
  let session: SessionRemoteLike | undefined
  ctx.inject(['remote'], (scope) => {
    session = (scope as unknown as { remote: { session?: SessionRemoteLike } }).remote.session
    return () => { session = undefined }
  })

  const handToAgent = (repo: RepoInfo, prompt: string): HandOff => {
    if (uiWorkspace === undefined) return 'unavailable'
    // 宿主一半明确标出是不是工作区；兼容旧数据时再退回按 key 判断。
    const isWorkspace = repo.isWorkspace ?? !repo.key.startsWith('extra-')
    uiWorkspace.startSession(isWorkspace ? repo.key : undefined, { prompt, whenDraftExists: 'replace' })
    return isWorkspace ? 'workspace' : 'default'
  }

  const openFile = async (path: string): Promise<OpenResult> => {
    if (session === undefined) return 'unavailable'
    try {
      const can = await session.canOpenWorkspacePath()
      if (!can.ok || can.value !== true) return 'unavailable'
      return (await session.openWorkspacePath({ path })).ok ? 'opened' : 'failed'
    } catch {
      return 'failed'
    }
  }

  const injected: DevTasksInjected = {
    api: createTasksApi(apiUrl),
    doneLimit: DONE_LIMIT,
    handToAgent,
    openFile,
    copyText,
    memory,
  }

  // 入口和页面是一对，放在一个生成器里一起挂：其中一个挂不上，另一个也不留。
  ctx.slots.inject('main', () => ctx.slots.inject('sidebar.panellist', function* () {
    yield ctx.slots.register({
      name: 'main', key: PANEL_ID, locale: NS,
      inject: (): DevTasksInjected => injected,
    }, DevTasksPage)
    yield ctx.slots.register({
      name: 'sidebar.panellist', id: PANEL_ID, order: PANEL_ORDER, locale: NS,
      label: () => t('panel'),
    }, SidebarIcon)
  }))
}
