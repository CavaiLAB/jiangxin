/**
 * 一条带界面的工具调用（tool.call.toolview 插槽里的视图）。
 *
 * 外观：标题行是 DSH 的 DisclosureRow，和通用的工具行同一个样子（图标、标题、分隔点、工具名）；
 * 下面是界面框，显示不了时是退路提示加这次调用的文字结果。
 *
 * 界面框（AppFrame）的规矩：
 *   - iframe 带 sandbox="allow-scripts"，里面是宿主一半的 view 路由下发的代理页（响应头再加一层 CSP sandbox，
 *     落在不透明的源里）；代理页用 srcdoc 建内框放界面文档，只在这一页和内框之间转发消息（见 src/host/proxy-page.ts）。
 *     allow 属性留空，摄像头、麦克风、定位、剪贴板一概不给。
 *   - 消息只发给这一个框的 contentWindow（目标源只能写 '*'：不透明的源写不出具体的源），
 *     收消息只认 event.source 是这个框、event.origin 是 'null'。
 *   - 代理页报告内框又加载了一次（内框被导航走，或者往外导航被拦下）：立刻停掉消息桥（不再发也不再收），拆掉框，换成提示。
 *     外框首次加载完成以后再出现一次加载（代理页本身被导航走）也一样处理。
 *   - 历史里的界面进了视口才加载；当场看着发生的调用立刻加载，模型写入参的过程也能看到。
 *
 * 右栏的「界面」页签（PanelTab.tsx）用的是这里同一个 AppBody、同一个 AppFrame：同一个代理页、同一套把关，
 * 是同一次调用的第二个界面实例。行每次渲染把这次调用现在的样子报给 PanelController，页签从那里读；
 * 标题行右边的按钮把这一次放到右栏（「在右侧打开」），历史里的调用也行。
 */
import {
  memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode,
} from 'react'
import {
  Button, DisclosureRow, IconInfoOutlineRegular, IconPanelLeftOutlineRegular, IconPluginPinwheelOutlineRegular,
  IconWarningOutlineRegular, TextShimmer, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { Notice, NoticeDescription, type NoticeTone } from '@jx/ui-kit'
import type { CallToolResult } from '../shared/mcp-apps.ts'
import { API, FRAME_ATTRIBUTE, PROXY_MESSAGE_KEY, type CatalogView, type UnavailableReason, type ViewCallRef } from '../shared/protocol.ts'
import { apiUrl, callTool, fetchResult, readResource, sendLog, type CatalogStore } from './api.ts'
import {
  argumentsFromRaw, argumentsFromView, deliveryOf, resultFromRecord, resultText, type ArgsView, type RecordedResult,
} from './args.ts'
import { AppBridge } from './bridge.ts'
import type { ToolViewOwnerProps } from './contract.ts'
import { initialHostContext, styleVariables, watchTheme } from './host-context.ts'
import type { McpAppsKey } from './locales.ts'
import type { PanelController, PanelEntry } from './panel.ts'
import css from './AppView.module.css'

export type Translate = TranslateNS<'jx.mcpApps'>

/** 注册时注入给视图（和右栏页签）的东西。 */
export interface McpAppsInjected {
  /** 目录：哪些工具带界面、现在能不能显示。 */
  catalog: CatalogStore
  /** 右栏「界面」页签：行把调用报给它，页签从它读。 */
  panel: PanelController
}

/** 视图拿到的全部属性：插槽给的这一条调用、注入的目录、文案。 */
export type AppViewProps = ToolViewOwnerProps & McpAppsInjected & { t: Translate }

const HOST_INFO = { name: 'jx-mcp-apps', version: '0.1.0' }
/** 首次加载完成以后，界面要在这么长时间里发来 ui/initialize，否则关掉。 */
const INIT_TIMEOUT_MS = 15_000
/** 界面报尺寸以前用的高度。 */
const DEFAULT_FRAME_HEIGHT = 360
const MIN_FRAME_HEIGHT = 48
/** 当场的调用取完整结果时的等待间隔：宿主一半截结果和对话记录落盘差不多同时，可能要等一下。 */
const LIVE_RESULT_DELAYS_MS = [0, 250, 500, 1000]

const REASON_KEY: Record<UnavailableReason, McpAppsKey> = {
  'connecting': 'reason.connecting',
  'waiting-credentials': 'reason.waiting-credentials',
  'disconnected': 'reason.disconnected',
  'failed': 'reason.failed',
  'resource-invalid': 'reason.resource-invalid',
}

const ROW_ICON = <IconPluginPinwheelOutlineRegular size={14} />

type Failure = 'navigated' | 'init-timeout'

/** 工具名里的服务名（目录里没有这个工具时才用得上）。 */
export function serverOf(toolName: string): string {
  return /^mcp__(.+?)__/.exec(toolName)?.[1] ?? toolName
}

/**
 * 在渲染时读入参：DSH 记下读过哪些字段，字段变了才重新渲染。
 * @returns 现在能给的入参（结果阶段而调用那一条不在已加载的记录里时为空），以及是不是已经写完。
 */
function readArguments(props: ToolViewOwnerProps): { args: Record<string, unknown> | undefined; complete: boolean } {
  switch (props.phase) {
    case 'preparing':
      return { args: argumentsFromView(props.block.args as ArgsView), complete: false }
    case 'start':
      return { args: argumentsFromRaw(props.block.argsRaw) ?? argumentsFromView(props.block.args as ArgsView), complete: true }
    case 'result':
      if (props.block.call === null) return { args: undefined, complete: true }
      return { args: argumentsFromRaw(props.block.call.argsRaw) ?? argumentsFromView(props.block.args as ArgsView), complete: true }
  }
}

/** 结果阶段的记录；还没到结果阶段时为空。 */
function recordOf(props: ToolViewOwnerProps): RecordedResult | undefined {
  if (props.phase !== 'result') return undefined
  return { content: props.block.content, isError: props.block.isError, error: props.block.error }
}

/**
 * 取当场截下的完整结果。当场的调用多等几下，历史里的只取一次。
 * @param stopped 视图已经卸载时返回 true，不再取。
 */
async function fullResult(ref: ViewCallRef, live: boolean, stopped: () => boolean): Promise<CallToolResult | undefined> {
  for (const delay of live ? LIVE_RESULT_DELAYS_MS : [0]) {
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
    if (stopped()) return undefined
    const result = await fetchResult(ref)
    if (result !== undefined) return result
  }
  return undefined
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 一条提示：图标加文字（DSH 的语义色，见 @jx/ui-kit 的 Notice）。 */
export function notice(tone: NoticeTone, text: string, role: 'status' | 'alert' = 'status'): ReactNode {
  return (
    <Notice tone={tone} role={role} data-jx-mcp-app-notice={tone}>
      {tone === 'neutral' ? <IconInfoOutlineRegular size={16} /> : <IconWarningOutlineRegular size={16} />}
      <NoticeDescription>{text}</NoticeDescription>
    </Notice>
  )
}

/** 退路提示下面的文字结果（对话记录里给模型的那段文字）。 */
function ResultText({ record, t }: { record: RecordedResult; t: Translate }) {
  const text = resultText(record)
  return (
    <pre className={css.resultText} data-error={record.isError || undefined} data-jx-mcp-app-fallback="">
      {text === '' ? t('fallback.empty') : text}
    </pre>
  )
}

interface AppFrameProps {
  view: CatalogView
  callId: string
  sessionId: string
  /** 现在能给的入参；complete 为真时是完整的。 */
  args: Record<string, unknown>
  /** args 的 JSON，用来判断入参有没有变。 */
  argsJson: string
  complete: boolean
  /** 结果阶段的记录；没到结果阶段时为空。 */
  record: RecordedResult | undefined
  /** 是不是当场看着调用发生的。 */
  live: boolean
  maxFrameHeight: number
  maxCallArgumentBytes: number
  t: Translate
  onFailure: (failure: Failure) => void
}

/** 沙箱里的界面框和它的消息桥。 */
function AppFrame(props: AppFrameProps) {
  const { view, callId, sessionId, live, maxFrameHeight, t } = props
  const toolName = view.toolName
  const containerRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const bridgeRef = useRef<AppBridge | null>(null)
  const loadsRef = useRef(0)
  const initTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(props)
  latest.current = props
  const [visible, setVisible] = useState(live)
  const [initialized, setInitialized] = useState(false)
  const [height, setHeight] = useState<number | undefined>(undefined)

  // 历史里的界面：进了视口（上下各多算 200px）才加载。被 DSH 折叠起来的轮次不在视口里，不会加载。
  useEffect(() => {
    if (visible) return
    const element = containerRef.current
    if (element === null) return
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      setVisible(true)
    }, { rootMargin: '200px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [visible])

  // 消息桥。框插进页面的同一个任务里装好（useLayoutEffect），框里的文档跑脚本以前一定已经在听了。
  useLayoutEffect(() => {
    if (!visible) return
    const frame = frameRef.current
    if (frame === null) return
    const ref: ViewCallRef = { tool: toolName, callId, sessionId }
    const bridge = new AppBridge({
      post: message => { frame.contentWindow?.postMessage(message, '*') },
      hostInfo: HOST_INFO,
      csp: view.csp,
      hostContext: () => initialHostContext({
        toolInfo: view.toolInfo,
        width: containerRef.current?.clientWidth ?? 0,
        maxHeight: latest.current.maxFrameHeight,
      }),
      callTool: (name, args) => callTool(ref, name, args),
      readResource: uri => readResource(ref, uri),
      log: entry => sendLog(toolName, entry),
      onSize: size => { if (size.height !== undefined) setHeight(size.height) },
      onInitialized: () => {
        clearTimeout(initTimerRef.current)
        setInitialized(true)
      },
      maxCallArgumentBytes: latest.current.maxCallArgumentBytes,
    })
    bridgeRef.current = bridge
    const onMessage = (event: MessageEvent): void => {
      if (event.source === null || event.source !== frame.contentWindow) return
      if (event.origin !== 'null') return
      // 代理页的控制消息：内框又加载了一次。界面自己也发得出这条，那只会让它自己被拆掉。
      if (isRecord(event.data) && event.data[PROXY_MESSAGE_KEY] === 'inner-navigated') {
        if (bridge.phase === 'dead') return
        bridge.kill()
        clearTimeout(initTimerRef.current)
        latest.current.onFailure('navigated')
        return
      }
      bridge.receive(event.data)
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      clearTimeout(initTimerRef.current)
      bridge.teardown()
      bridgeRef.current = null
    }
    // 框和消息桥跟着这一次挂载走；目录后来变了也不重建（框的 CSP 在加载时就定了）。
  }, [visible])

  const onLoad = useCallback(() => {
    loadsRef.current += 1
    const bridge = bridgeRef.current
    if (bridge === null) return
    if (loadsRef.current === 1) {
      initTimerRef.current = setTimeout(() => {
        if (bridge.phase !== 'waiting') return
        bridge.kill()
        latest.current.onFailure('init-timeout')
      }, INIT_TIMEOUT_MS)
      return
    }
    // 外框首次加载以后又加载了一次：代理页本身被导航走了（正常情况下不会发生：只有我们自己的脚本在代理页里跑，
    // 内框也导航不了它）。界面在内框里导航，由代理页报告（见上面的控制消息）。
    bridge.kill()
    latest.current.onFailure('navigated')
  }, [])

  // 入参：写完以前给部分入参（消息桥限频），写完以后给完整的，只给一次。
  useEffect(() => {
    const bridge = bridgeRef.current
    if (bridge === null) return
    const { args, complete } = latest.current
    if (complete) bridge.setToolInput(args)
    else bridge.setToolInputPartial(args)
  }, [visible, props.argsJson, props.complete])

  // 结果：取消、中断、没批准的发 tool-cancelled；别的错误发对话记录里的文字（标成错误）；不是错误的先取当场截下的
  // 完整结果，取不到用对话记录里的文字。结果是错误时消息桥不放行界面代调工具、读资源。
  const hasRecord = props.record !== undefined
  useEffect(() => {
    const bridge = bridgeRef.current
    const record = latest.current.record
    if (bridge === null || record === undefined) return
    const delivery = deliveryOf(record)
    if (delivery.kind === 'cancelled') {
      bridge.setToolCancelled(delivery.reason)
      return
    }
    if (delivery.kind === 'error') {
      bridge.setToolResult(delivery.result)
      return
    }
    let stopped = false
    void fullResult({ tool: toolName, callId, sessionId }, live, () => stopped).then(result => {
      if (!stopped) bridge.setToolResult(result ?? resultFromRecord(record))
    })
    return () => { stopped = true }
  }, [visible, hasRecord, toolName, callId, sessionId, live])

  // 宽度和深浅色变了告诉界面。
  useEffect(() => {
    if (!visible) return
    const element = containerRef.current
    if (element === null) return
    let lastWidth = Math.round(element.clientWidth)
    const observer = new ResizeObserver(() => {
      const width = Math.round(element.clientWidth)
      if (width === 0 || width === lastWidth) return
      lastWidth = width
      bridgeRef.current?.setHostContext({ containerDimensions: { width, maxHeight: latest.current.maxFrameHeight } })
    })
    observer.observe(element)
    const stopTheme = watchTheme(theme => bridgeRef.current?.setHostContext({ theme, styles: { variables: styleVariables() } }))
    return () => {
      observer.disconnect()
      stopTheme()
    }
  }, [visible])

  const frameHeight = Math.min(Math.max(height ?? DEFAULT_FRAME_HEIGHT, MIN_FRAME_HEIGHT), maxFrameHeight)
  const marker = { [FRAME_ATTRIBUTE]: toolName }
  return (
    <div ref={containerRef} className={css.card} data-border={view.prefersBorder === false ? 'false' : undefined}>
      {!initialized && (
        <div className={css.loading}>
          <TextShimmer active>{t('state.loading')}</TextShimmer>
        </div>
      )}
      {visible && (
        <iframe
          ref={frameRef}
          {...marker}
          className={css.frame}
          src={apiUrl(API.view, { tool: toolName })}
          sandbox="allow-scripts"
          allow=""
          referrerPolicy="no-referrer"
          title={t('frame.title', { server: view.server })}
          style={{ height: initialized ? frameHeight : 0 }}
          onLoad={onLoad}
        />
      )}
    </div>
  )
}

/** 一次调用的界面部分：界面框，显示不了时是退路提示加文字结果。对话里的行和右栏的页签各放一个，各管各的。 */
export interface AppBodyProps {
  /** 目录里这个工具的条目；目录里没有时为空。 */
  view: CatalogView | undefined
  /** 服务名（提示里用）。 */
  server: string
  entry: PanelEntry
  sessionId: string
  catalog: CatalogStore
  t: Translate
}

/** 界面部分。界面框出过事（导航走了、没按时启动）就换成提示，这个状态跟着组件走。 */
export function AppBody({ view, server, entry, sessionId, catalog, t }: AppBodyProps) {
  const [failure, setFailure] = useState<Failure | undefined>(undefined)
  const { args, record } = entry
  const resultBlock = record === undefined ? null : <ResultText record={record} t={t} />
  const domainsNotice = view !== undefined && view.state === 'ready' && view.missingDomains.length > 0
    ? notice('warning', t('notice.missingDomains', { server, domains: view.missingDomains.join('、') }))
    : null

  if (view === undefined) return <>{notice('neutral', t('notice.unknownView'))}{resultBlock}</>
  if (view.state === 'unavailable') {
    const reason = t(REASON_KEY[view.reason ?? 'disconnected'])
    return <>{notice('neutral', t('notice.unavailable', { server, reason }))}{resultBlock}</>
  }
  if (args === undefined) return <>{notice('neutral', t('notice.noArguments'))}{resultBlock}</>
  if (failure !== undefined) {
    return (
      <>
        {domainsNotice}
        {failure === 'navigated'
          ? notice('danger', t('notice.navigated'), 'alert')
          : notice('warning', t('notice.initTimeout', { seconds: INIT_TIMEOUT_MS / 1000 }))}
        {resultBlock}
      </>
    )
  }
  return (
    <>
      {domainsNotice}
      <AppFrame
        view={view}
        callId={entry.callId}
        sessionId={sessionId}
        args={args}
        argsJson={entry.argsJson}
        complete={entry.complete}
        record={record}
        live={entry.live}
        maxFrameHeight={catalog.maxFrameHeight}
        maxCallArgumentBytes={catalog.maxCallArgumentBytes}
        t={t}
        onFailure={setFailure}
      />
    </>
  )
}

/** 调用开始的时间：当场的用这一阶段开始的时间（第一次报上来的是准备阶段），历史里的用工具调用那一条的时间。 */
function startedAt(props: ToolViewOwnerProps): number {
  return props.phase === 'result' ? props.block.callTime ?? props.block.time : props.block.time
}

/** 插槽里注册的视图。 */
export const AppView = memo(function AppView(props: AppViewProps) {
  const { toolName, callId, sessionId, t, catalog, panel } = props
  const view = useSyncExternalStore(catalog.subscribe, () => catalog.get(toolName))
  const sidebar = useSyncExternalStore(panel.subscribeAvailable, panel.available)
  const server = view?.server ?? serverOf(toolName)
  const toolLabel = view?.tool ?? toolName
  const [open, setOpen] = useState(true)
  const toggle = useCallback(() => setOpen(value => !value), [])
  // 挂上时还没有结果，就是当场看着调用发生的。
  const [live] = useState(props.phase !== 'result')
  const { args, complete } = readArguments(props)
  const argsJson = args === undefined ? '' : JSON.stringify(args)
  const record = recordOf(props)
  const running = props.phase !== 'result'
  const entry: PanelEntry = { toolName, callId, phase: props.phase, args, argsJson, complete, record, live }
  const latest = useRef(entry)
  latest.current = entry
  const time = startedAt(props)
  const ready = view?.state === 'ready'

  // 每次渲染把这次调用现在的样子报给右栏的页签（没变的话那边不动）；当场的调用在条件满足时自动打开页签一次。
  useEffect(() => {
    panel.report(sessionId, { ...latest.current, time }, ready)
  })

  const openInPanel = useCallback(() => { panel.show(sessionId, latest.current) }, [panel, sessionId])

  const collapsedContent = useMemo(() => (
    <>
      <span className={css.sep} data-shimmer-decoration aria-hidden />
      <span className={css.summary}><TextShimmer>{toolLabel}</TextShimmer></span>
    </>
  ), [toolLabel])

  const accessory = sidebar
    ? (
        <Tooltip label={t('panel.open')} side="top" delayMs={500}>
          <Button
            size="sm"
            className={css.openButton}
            aria-label={t('panel.openAria', { server })}
            data-jx-mcp-app-open-panel=""
            onClick={openInPanel}
          >
            <IconPanelLeftOutlineRegular size={16} className={css.openIcon} />
          </Button>
        </Tooltip>
      )
    : undefined

  return (
    <div className={css.root} data-jx-mcp-app={toolName} data-call-id={callId} data-phase={props.phase}>
      {running && (
        <span className={css.visuallyHidden}>{t(props.phase === 'preparing' ? 'state.preparing' : 'state.running')}</span>
      )}
      <DisclosureRow
        leadingClassName={css.leading}
        titleClassName={css.title}
        icon={ROW_ICON}
        title={t('title', { server })}
        running={running}
        open={open}
        expandable
        expandOnRowClick
        keepContentWhenOpen
        onToggle={toggle}
        collapsedContent={collapsedContent}
        headerAccessory={accessory}
      />
      <div className={css.body} hidden={!open}>
        <AppBody view={view} server={server} entry={entry} sessionId={sessionId} catalog={catalog} t={t} />
      </div>
    </div>
  )
})
