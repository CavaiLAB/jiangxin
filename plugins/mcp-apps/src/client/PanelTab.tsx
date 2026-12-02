/**
 * 右栏的「界面」页签：页签的内容（sidebar.right.pane.tab）和页签上的标题（sidebar.right.pane.tab.title）。
 *
 * 一个会话只有一个这样的页签，显示这个会话最近一次带界面的调用（用户点名了就是点名的那一次，见 panel.ts）。
 * 内容用的是对话里那一条同一个 AppBody：同一个界面框、同一个代理页、同一套把关，是同一次调用的第二个界面实例，
 * 状态各管各的。换了一次调用就换一个界面框（按调用编号重新挂上），旧的拆掉。
 *
 * 页签标题是「<服务名> 的界面」，跟着显示的那一次变；还没有调用时是「界面」。标题和页签地址里都不带入参。
 *
 * 自动打开的暂停和恢复也从这里报给 panel.ts（见那边的文件开头）：标题看右栏由展开变成收起，内容看自己正被看见。
 * 这两件各放在一个不画东西的小组件里，右栏的布局每变一次只重画它们，不重画界面框。
 * 内容上的 data-auto-open 是这个会话的自动打开现在开着（on）还是暂停（paused），给检查和排查用。
 */
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { IconPluginPinwheelOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { AppBody, notice, serverOf, type McpAppsInjected, type Translate } from './AppView.tsx'
import type { UsePanelTabInfo } from './contract.ts'
import type { PanelEntry } from './panel.ts'
import css from './AppView.module.css'

/** 页签内容和标题拿到的属性：会话、页签信息的钩子、注入的目录和页签数据、文案。 */
export type PanelTabProps = { sessionId: string; useTabInfo: UsePanelTabInfo } & McpAppsInjected & { t: Translate }

type WatchProps = Pick<PanelTabProps, 'sessionId' | 'useTabInfo' | 'panel'>

/** 这个会话现在要显示的那一次。 */
function useCurrentEntry({ sessionId, panel }: Pick<PanelTabProps, 'sessionId' | 'panel'>): PanelEntry | undefined {
  const subscribe = useCallback((listener: () => void) => panel.store.subscribe(sessionId, listener), [panel, sessionId])
  return useSyncExternalStore(subscribe, () => panel.store.current(sessionId))
}

/** 这个会话的自动打开暂停着没有。 */
function usePaused({ sessionId, panel }: Pick<PanelTabProps, 'sessionId' | 'panel'>): boolean {
  const subscribe = useCallback((listener: () => void) => panel.subscribePaused(sessionId, listener), [panel, sessionId])
  return useSyncExternalStore(subscribe, () => panel.paused(sessionId))
}

/** 页签内容正被看见的这段时间报给 panel：恢复自动打开；页签浮在外面时 panel 也靠它知道不用再开一份。 */
function SeenWatch({ sessionId, useTabInfo, panel }: WatchProps): ReactNode {
  const visible = useTabInfo().tab.visible
  useEffect(() => (visible ? panel.seen(sessionId) : undefined), [panel, sessionId, visible])
  return null
}

/** 右栏由展开变成收起时报给 panel：用户自己收起，暂停自动打开。刚挂上时的样子不算变化。 */
function CollapseWatch({ sessionId, useTabInfo, panel }: WatchProps): ReactNode {
  const expanded = useTabInfo().sidebar.expanded
  const previous = useRef(expanded)
  useEffect(() => {
    if (previous.current && !expanded) panel.pause(sessionId)
    previous.current = expanded
  }, [panel, sessionId, expanded])
  return null
}

/** 页签的内容。 */
export function PanelTab({ sessionId, useTabInfo, t, catalog, panel }: PanelTabProps): ReactNode {
  const entry = useCurrentEntry({ sessionId, panel })
  const autoOpen = usePaused({ sessionId, panel }) ? 'paused' : 'on'
  const view = useSyncExternalStore(catalog.subscribe, () => (entry === undefined ? undefined : catalog.get(entry.toolName)))
  const watch = <SeenWatch sessionId={sessionId} useTabInfo={useTabInfo} panel={panel} />
  if (entry === undefined) {
    return <div className={css.panel} data-jx-mcp-app-panel="" data-auto-open={autoOpen}>{watch}{notice('neutral', t('panel.empty'))}</div>
  }
  return (
    <div className={css.panel} data-jx-mcp-app-panel={entry.toolName} data-call-id={entry.callId} data-phase={entry.phase} data-auto-open={autoOpen}>
      {watch}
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
export function PanelTitle({ sessionId, useTabInfo, t, catalog, panel }: PanelTabProps): ReactNode {
  const entry = useCurrentEntry({ sessionId, panel })
  const view = useSyncExternalStore(catalog.subscribe, () => (entry === undefined ? undefined : catalog.get(entry.toolName)))
  const label = entry === undefined ? t('panel.title') : t('title', { server: view?.server ?? serverOf(entry.toolName) })
  return (
    <>
      <CollapseWatch sessionId={sessionId} useTabInfo={useTabInfo} panel={panel} />
      <IconPluginPinwheelOutlineRegular size={16} className={css.titleIcon} />
      <span data-jx-mcp-app-panel-title="">{label}</span>
    </>
  )
}
