import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Button, Menu, type MenuItem } from '@deepseek-ai/dsh-client-ui-primitives'
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2, Minimize2, Pin, Star, X } from 'lucide-react'
import type { JxPageDescriptor } from '@jx/platform/contracts'
import type { Appearance } from './appearance'
import { routePath, type ConsoleRoute } from './console-route'

export interface WorkspaceTab {
  id: string
  route: ConsoleRoute
  pinned: boolean
  visited: number
}
const home: WorkspaceTab = { id: 'home', route: 'home', pinned: true, visited: 0 }
const initial = [home]
const storagePrefix = 'jx.console.tabs.v1.'

function readTabs(key: string, pages: readonly JxPageDescriptor[]): WorkspaceTab[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storagePrefix + key) ?? '[]')
    if (!Array.isArray(stored)) return initial
    return [home, ...stored.filter((tab, index) => tab && tab.id !== 'home' && typeof tab.visited === 'number'
      && typeof tab.pinned === 'boolean' && pages.some(page => page.id === tab.id && page.routes.includes(tab.route))
      && stored.findIndex(other => other?.id === tab.id) === index)]
  } catch { return initial }
}

function trim(tabs: WorkspaceTab[], max: number, active: string) {
  if (!max || tabs.length <= max) return tabs
  const candidates = tabs.filter(tab => !tab.pinned && tab.id !== active).sort((a, b) => a.visited - b.visited)
  const evict = new Set(candidates.slice(0, tabs.length - max).map(tab => tab.id))
  return tabs.filter(tab => !evict.has(tab.id))
}

export function useWorkspaceTabs({ storageKey, pages, active, route, preferences, navigate }: {
  storageKey: string; pages: readonly JxPageDescriptor[]; active?: JxPageDescriptor; route: ConsoleRoute; preferences: Appearance; navigate(route: ConsoleRoute): void
}) {
  const [tabs, setTabs] = useState(() => preferences.tabsPersist ? readTabs(storageKey, pages) : initial)
  const [mounted, setMounted] = useState<string[]>([])
  const [generation, setGeneration] = useState<Record<string, number>>({})
  const [maximized, setMaximized] = useState(false)
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const list: unknown = JSON.parse(localStorage.getItem(storagePrefix + storageKey + '.favorites') ?? '[]')
      return Array.isArray(list) ? list.filter(id => typeof id === 'string') : []
    } catch { return [] }
  })
  const current = active?.id ?? 'home'
  const destination = (active?.routes.includes(route) ? route : active?.routes[0] ?? 'home') as ConsoleRoute

  useLayoutEffect(() => {
    const time = Date.now()
    setTabs(previous => {
      const available = previous.filter(tab => pages.some(page => page.id === tab.id))
      const found = available.some(tab => tab.id === current)
      const next = found ? available.map(tab => tab.id === current ? { ...tab, route: destination, visited: time } : tab) :
        [...available, { id: current, route: destination, pinned: current === 'home', visited: time }]
      return trim(next, preferences.maxTabs, current)
    })
    setMounted(previous => previous.includes(current) ? previous : [...previous, current])
  }, [current, destination, pages, preferences.maxTabs])

  useEffect(() => {
    try {
      if (preferences.tabsPersist) localStorage.setItem(storagePrefix + storageKey, JSON.stringify(tabs))
      else localStorage.removeItem(storagePrefix + storageKey)
    } catch { /* 本窗口中的页签仍可用。 */ }
  }, [storageKey, tabs, preferences.tabsPersist])

  useEffect(() => {
    try { localStorage.setItem(storagePrefix + storageKey + '.favorites', JSON.stringify(favorites)) }
    catch { /* 收藏仅在本窗口保留。 */ }
  }, [favorites, storageKey])

  function close(ids: string[]) {
    const remove = new Set(ids.filter(id => tabs.some(tab => tab.id === id && !tab.pinned)))
    if (!remove.size) return
    const index = tabs.findIndex(tab => tab.id === current)
    const next = tabs.filter(tab => !remove.has(tab.id))
    if (remove.has(current)) {
      const sibling = tabs.slice(index + 1).find(tab => !remove.has(tab.id)) ?? tabs.slice(0, index).reverse().find(tab => !remove.has(tab.id))
      navigate((sibling ?? home).route)
    }
    setTabs(next)
    setMounted(previous => previous.filter(id => !remove.has(id)))
  }

  function reorder(from: string, to: string) {
    if (from === to || from === 'home' || to === 'home') return
    setTabs(previous => {
      const source = previous.findIndex(tab => tab.id === from)
      const target = previous.findIndex(tab => tab.id === to)
      if (source < 0 || target < 0) return previous
      const result = [...previous]
      result.splice(target, 0, ...result.splice(source, 1))
      return result
    })
  }

  function pin(id: string) {
    if (id === 'home') return
    setTabs(previous => trim(previous.map(tab => tab.id === id ? { ...tab, pinned: !tab.pinned } : tab), preferences.maxTabs, current))
  }
  const reload = (id = current) => setGeneration(previous => ({ ...previous, [id]: (previous[id] ?? 0) + 1 }))
  const favorite = (id: string) => setFavorites(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])
  return { tabs, mounted, generation, maximized, setMaximized, favorites, favorite, current, close, reorder, pin, reload }
}

export type TabsController = ReturnType<typeof useWorkspaceTabs>

export function WorkspaceBar({ state, pages, appearance, navigate, pageLabel }: {
  state: TabsController; pages: readonly JxPageDescriptor[]; appearance: Appearance; pageLabel(page: JxPageDescriptor): string
  navigate(route: ConsoleRoute, event?: MouseEvent<HTMLAnchorElement>): void
}) {
  const [menu, setMenu] = useState<{ id: string; point: { x: number; y: number }; trigger: HTMLElement } | null>(null)
  const [more, setMore] = useState(false)
  const dragId = useRef('')
  const scroll = useRef<HTMLDivElement>(null)
  const { tabs, current } = state
  const en = appearance.locale === 'en'
  const [edges, setEdges] = useState({ overflow: false, left: false, right: false })
  const menuTab = tabs.find(tab => tab.id === (menu?.id ?? current))
  const index = tabs.indexOf(menuTab ?? home)
  const translate: Record<string, string> = {
    '关闭': 'Close', '取消固定': 'Unpin', '固定': 'Pin', '还原': 'Restore', '最大化': 'Maximize',
    '重新加载': 'Reload', '关闭左侧标签页': 'Close tabs to the left', '关闭右侧标签页': 'Close tabs to the right',
    '关闭其它标签页': 'Close other tabs', '关闭全部标签页': 'Close all tabs', '收藏菜单': 'Add to favorites', '取消收藏菜单': 'Remove from favorites',
  }
  const actions = [
    { id: 'close', label: '关闭', disabled: menuTab?.pinned },
    { id: 'pin', label: menuTab?.pinned ? '取消固定' : '固定', disabled: menuTab?.id === 'home' },
    { id: 'maximize', label: state.maximized ? '还原' : '最大化' },
    { id: 'reload', label: '重新加载' },
    { id: 'left', label: '关闭左侧标签页', disabled: !tabs.slice(0, index).some(tab => !tab.pinned) },
    { id: 'right', label: '关闭右侧标签页', disabled: !tabs.slice(index + 1).some(tab => !tab.pinned) },
    { id: 'others', label: '关闭其它标签页', disabled: !tabs.some(tab => tab.id !== menuTab?.id && !tab.pinned) },
    { id: 'all', label: '关闭全部标签页', disabled: !tabs.some(tab => !tab.pinned) },
    { id: 'favorite', label: menuTab && state.favorites.includes(menuTab.id) ? '取消收藏菜单' : '收藏菜单' },
  ] satisfies MenuItem[]
  const barActions = en ? actions.map(item => ({ ...item, label: translate[item.label] ?? item.label })) : actions

  function onAction(action: string) {
    setMenu(null); setMore(false)
    if (!menuTab) return
    const id = menuTab.id
    if (action === 'close') state.close([id])
    if (action === 'pin') state.pin(id)
    if (action === 'maximize') { if (id !== current) navigate(menuTab.route); state.setMaximized(!state.maximized) }
    if (action === 'reload') state.reload(id)
    if (action === 'left') state.close(tabs.slice(0, index).map(tab => tab.id))
    if (action === 'right') state.close(tabs.slice(index + 1).map(tab => tab.id))
    if (action === 'others') state.close(tabs.filter(tab => tab.id !== id).map(tab => tab.id))
    if (action === 'all') state.close(tabs.map(tab => tab.id))
    if (action === 'favorite') state.favorite(id)
  }

  // 页签先由父级 layout effect 登记，激活时 DOM 可能还没有新增项。
  // 按整个外框测量，避免只露出链接而把右侧关闭键裁掉。
  const tabOrder = tabs.map(tab => tab.id).join('|')
  useLayoutEffect(() => {
    const strip = scroll.current
    if (!strip) return
    function measure() {
      if (!strip) return
      const limit = strip.scrollWidth - strip.clientWidth
      const next = { overflow: limit > 1, left: strip.scrollLeft > 1, right: strip.scrollLeft < limit - 1 }
      setEdges(prev => prev.overflow === next.overflow && prev.left === next.left && prev.right === next.right ? prev : next)
    }
    function reveal() {
      measure()
      const selected = strip?.querySelector<HTMLElement>('.jx-tab-wrap[data-active=true]')
      if (!strip || !selected) return
      const { left, right } = selected.getBoundingClientRect()
      const viewport = strip.getBoundingClientRect()
      const distance = left < viewport.left ? left - viewport.left - 6 : right > viewport.right ? right - viewport.right + 6 : 0
      if (distance) strip.scrollBy?.({ left: distance, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    }
    reveal()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(reveal)
    observer?.observe(strip)
    strip.addEventListener('scroll', measure, { passive: true })
    return () => { observer?.disconnect(); strip.removeEventListener('scroll', measure) }
  }, [current, tabOrder, en, appearance.tabsIcon, appearance.tabStyle])

  useEffect(() => { setMore(false); setMenu(null) }, [current])
  function pan(direction: number) {
    const strip = scroll.current
    if (strip) strip.scrollBy({ left: direction * strip.clientWidth * .75, behavior: 'smooth' })
  }
  // 使用非被动监听，滚轮转为横向移动时阻止页面同时滚动。
  useEffect(() => {
    const element = scroll.current
    if (!appearance.tabsWheel || !element) return
    const wheel = (event: WheelEvent) => {
      if (!event.deltaX && !event.ctrlKey && element.scrollWidth > element.clientWidth) {
        event.preventDefault()
        element.scrollLeft += event.deltaY
      }
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [appearance.tabsWheel])

  return <div className="jx-tabbar" data-style={appearance.tabStyle} aria-label="Tab页签">
    {edges.overflow && <button type="button" className="jx-tab-pan" aria-label={en ? 'Scroll tabs left' : '向左滚动页签'}
      disabled={!edges.left} onClick={() => pan(-1)}><ChevronLeft size={16} /></button>}
    <div className="jx-tab-scroll" role="tablist" aria-label={en ? 'Workspace tabs' : '工作区页签'} ref={scroll}>
      {tabs.map((tab, i) => {
        const page = pages.find(item => item.id === tab.id)
        if (!page) return null
        const label = pageLabel(page)
        return <div key={tab.id} role="presentation" className="jx-tab-wrap" data-active={tab.id === current} data-pinned={tab.pinned}
          draggable={appearance.tabsDraggable && tab.id !== 'home'} onDragStart={event => {
            dragId.current = tab.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', tab.id)
          }} onDragEnd={() => { dragId.current = '' }} onDragOver={event => {
            if (appearance.tabsDraggable && dragId.current && tab.id !== 'home') { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }
          }} onDrop={event => { event.preventDefault(); if (dragId.current) state.reorder(dragId.current, tab.id); dragId.current = '' }}
          onAuxClick={event => { if (appearance.tabsMiddleClick && event.button === 1) { event.preventDefault(); state.close([tab.id]) } }}
          onContextMenu={event => {
            event.preventDefault(); setMore(false)
            const target = event.currentTarget.querySelector('a')!
            setMenu({ id: tab.id, trigger: target, point: { x: event.clientX, y: event.clientY } })
          }}>
          {appearance.tabStyle === 'chrome' && <><svg className="jx-tab-ear start" width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M0 12C8 12 12 8 12 0V12Z" /></svg>
            <svg className="jx-tab-ear end" width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M0 12V0C0 8 4 12 12 12Z" /></svg></>}
          <a id={'workspace-tab-' + tab.id} role="tab" aria-selected={tab.id === current} aria-controls={'workspace-panel-' + tab.id}
            tabIndex={tab.id === current ? 0 : -1} href={routePath(tab.route)} onClick={event => navigate(tab.route, event)}
            onKeyDown={event => {
              if (event.key === 'Delete') { event.preventDefault(); state.close([tab.id]); return }
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                event.preventDefault()
                const box = event.currentTarget.getBoundingClientRect()
                setMore(false); setMenu({ id: tab.id, trigger: event.currentTarget, point: { x: box.left, y: box.bottom } })
                return
              }
              const nextIndex = event.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length
                : event.key === 'ArrowRight' ? (i + 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
              const next = tabs[nextIndex]
              if (!next) return
              event.preventDefault(); navigate(next.route); document.getElementById('workspace-tab-' + next.id)?.focus()
            }}>
            {appearance.tabsIcon && page.icon()}<span>{label}</span>{state.favorites.includes(tab.id) && <Star size={12} aria-label="已收藏" />}
            {tab.pinned && tab.id !== 'home' && <Pin size={12} aria-label="已固定" />}
          </a>
          {!tab.pinned && <button type="button" className="jx-tab-close" aria-label={(en ? 'Close ' : '关闭 ') + label} onClick={() => state.close([tab.id])}><X size={13} /></button>}
        </div>
      })}
    </div>
    {edges.overflow && <button type="button" className="jx-tab-pan" aria-label={en ? 'Scroll tabs right' : '向右滚动页签'}
      disabled={!edges.right} onClick={() => pan(1)}><ChevronRight size={16} /></button>}
    {appearance.tabsMore && <Menu open={more} side="bottom" listClassName="jx-tab-actions-menu" anchor={<Button size="sm" variant="ghost" aria-label={en ? 'More tab actions' : '更多页签操作'} aria-haspopup="menu" aria-expanded={more}
      onClick={() => { setMenu(null); setMore(!more) }}>{en ? 'More' : '更多'} <ChevronDown size={13} /></Button>}
      items={barActions} autoFocus align="end" portal onSelect={onAction} onClose={() => setMore(false)} />}
    {appearance.tabsMaximize && <Button size="sm" variant="ghost" aria-label={state.maximized ? (en ? 'Restore workspace' : '还原工作区') : (en ? 'Maximize workspace' : '最大化工作区')} title={state.maximized ? (en ? 'Restore workspace' : '还原工作区') : (en ? 'Maximize workspace' : '最大化工作区')}
      icon={state.maximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />} onClick={() => state.setMaximized(!state.maximized)} />}
    {menu && <Menu anchor={null} open items={barActions} anchorPoint={menu.point} returnFocus={() => menu.trigger}
      contextual portal autoFocus onClose={() => setMenu(null)} onSelect={onAction} />}
  </div>
}
