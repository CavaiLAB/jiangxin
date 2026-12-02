/**
 * 右栏的「界面」页签：页签的内容（sidebar.right.pane.tab）和页签上的标题（sidebar.right.pane.tab.title）。
 *
 * 一个会话只有一个这样的页签，显示这个会话最近一次带界面的调用（用户点名了就是点名的那一次，见 panel.ts）。
 * 内容用的是对话里那一条同一个 AppBody：同一个界面框、同一个代理页、同一套把关，是同一次调用的第二个界面实例，
 * 状态各管各的。换了一次调用就换一个界面框（按调用编号重新挂上），旧的拆掉。
 *
 * 页签标题是「<服务名> 的界面」，跟着显示的那一次变；还没有调用时是「界面」。标题和页签地址里都不带入参。
 */
import { useCallback, useSyncExternalStore, type ReactNode } from 'react'
import { IconPluginPinwheelOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { AppBody, notice, serverOf, type McpAppsInjected, type Translate } from './AppView.tsx'
import type { UsePanelTabInfo } from './contract.ts'
import type { PanelEntry } from './panel.ts'
import css from './AppView.module.css'

/** 页签内容和标题拿到的属性：会话、页签信息的钩子、注入的目录和页签数据、文案。 */
export type PanelTabProps = { sessionId: string; useTabInfo: UsePanelTabInfo } & McpAppsInjected & { t: Translate }

/** 这个会话现在要显示的那一次。 */
function useCurrentEntry({ sessionId, panel }: Pick<PanelTabProps, 'sessionId' | 'panel'>): PanelEntry | undefined {
  const subscribe = useCallback((listener: () => void) => panel.store.subscribe(sessionId, listener), [panel, sessionId])
  return useSyncExternalStore(subscribe, () => panel.store.current(sessionId))
}

/** 页签的内容。 */
export function PanelTab({ sessionId, t, catalog, panel }: PanelTabProps): ReactNode {
  const entry = useCurrentEntry({ sessionId, panel })
  const view = useSyncExternalStore(catalog.subscribe, () => (entry === undefined ? undefined : catalog.get(entry.toolName)))
  if (entry === undefined) {
    return <div className={css.panel} data-jx-mcp-app-panel="">{notice('neutral', t('panel.empty'))}</div>
  }
  return (
    <div className={css.panel} data-jx-mcp-app-panel={entry.toolName} data-call-id={entry.callId} data-phase={entry.phase}>
      <AppBody
        key={entry.callId}
        view={view}
        server={view?.server ?? serverOf(entry.toolName)}
        entry={entry}
        sessionId={sessionId}
        catalog={catalog}
        t={t}
      />
    </div>
  )
}

/** 页签上的标题。 */
export function PanelTitle({ sessionId, t, catalog, panel }: PanelTabProps): ReactNode {
  const entry = useCurrentEntry({ sessionId, panel })
  const view = useSyncExternalStore(catalog.subscribe, () => (entry === undefined ? undefined : catalog.get(entry.toolName)))
  const label = entry === undefined ? t('panel.title') : t('title', { server: view?.server ?? serverOf(entry.toolName) })
  return (
    <>
      <IconPluginPinwheelOutlineRegular size={16} className={css.titleIcon} />
      <span data-jx-mcp-app-panel-title="">{label}</span>
    </>
  )
}
