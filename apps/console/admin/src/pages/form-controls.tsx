import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { PortalContainerProvider, usePortalContainer } from '@jx/ui-kit'
import {
  Calendar as CalendarIcon, Check, ChevronDown, ChevronLeft, ChevronRight,
  ChevronsLeft, ChevronsRight, Search, X,
} from 'lucide-react'
export { IconPickerBox, LUCIDE_ICON_CATALOG as MENU_ICON_CATALOG, MenuIconGraphic, renderMenuIcon } from './icon-picker'

export { PortalContainerProvider }

export interface SelectOption {
  id: string
  name: string
  disabled?: boolean
}

export interface TreeOptionNode {
  id: string
  parentId: string | null
  name: string
  icon?: ReactNode
  disabled?: boolean
  badge?: string
}

interface FloatingPosition {
  top: number
  left: number
  minWidth: number
  maxHeight: number
}

function useFloatingPopup(open: boolean, setOpen: (next: boolean) => void, preferredMaxHeight = 320) {
  const triggerRef = useRef<HTMLElement | null>(null)
  const popupRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<FloatingPosition>({ top: 0, left: 0, minWidth: 180, maxHeight: preferredMaxHeight })

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    function updatePosition() {
      const el = triggerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280
      const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800
      const minWidth = Math.max(rect.width, 160)
      const spaceBelow = vh - rect.bottom - 12
      const spaceAbove = rect.top - 12
      const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow
      const maxHeight = Math.max(150, Math.min(preferredMaxHeight, openUpward ? spaceAbove : Math.max(spaceBelow, 220)))
      const left = Math.max(8, Math.min(rect.left, vw - minWidth - 8))
      const top = openUpward ? Math.max(8, rect.top - Math.min(maxHeight, 260) - 6) : rect.bottom + 5
      setPos({ top, left, minWidth, maxHeight })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, preferredMaxHeight])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, setOpen])

  return { triggerRef, popupRef, pos }
}

function useFormResetSync(
  hostRef: React.RefObject<HTMLElement | null>,
  uncontrolled: boolean,
  defaultValue: string,
  onResetValue: (val: string) => void,
) {
  useEffect(() => {
    if (!uncontrolled) return
    const form = hostRef.current?.closest('form')
    if (!form) return
    const handleReset = () => onResetValue(defaultValue)
    form.addEventListener('reset', handleReset)
    return () => form.removeEventListener('reset', handleReset)
  }, [hostRef, uncontrolled, defaultValue, onResetValue])
}

export function collectSubtreeIds(nodes: readonly { id: string; parentId: string | null }[], rootId: string): Set<string> {
  const excluded = new Set<string>([rootId])
  let added = true
  while (added) {
    added = false
    for (const node of nodes) {
      if (node.parentId && excluded.has(node.parentId) && !excluded.has(node.id)) {
        excluded.add(node.id)
        added = true
      }
    }
  }
  return excluded
}

export function SelectBox({
  id,
  name,
  value,
  defaultValue = '',
  change,
  items,
  empty,
  placeholder = '请选择',
  disabled = false,
  required = false,
  clearable = false,
  searchable,
  compact = false,
  ariaLabel,
}: {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  change?(value: string): void
  items: readonly SelectOption[]
  empty?: string
  placeholder?: string
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  searchable?: boolean
  compact?: boolean
  ariaLabel?: string
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const portalTarget = usePortalContainer() ?? (typeof document !== 'undefined' ? document.body : null)
  const uncontrolled = value === undefined
  const [internal, setInternal] = useState(defaultValue)
  const current = uncontrolled ? internal : value
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const { triggerRef, popupRef, pos } = useFloatingPopup(open, setOpen, 288)

  useFormResetSync(triggerRef, uncontrolled, defaultValue, setInternal)

  const allOptions = useMemo<SelectOption[]>(() => (
    empty !== undefined ? [{ id: '', name: empty }, ...items] : [...items]
  ), [empty, items])

  const selectedOption = allOptions.find(opt => opt.id === current)
  const isPlaceholder = !selectedOption || (selectedOption.id === '' && empty === undefined)
  const displayLabel = selectedOption ? selectedOption.name : placeholder
  const showSearch = searchable ?? allOptions.length >= 9
  const kw = query.trim().toLocaleLowerCase()
  const filtered = kw ? allOptions.filter(opt => opt.name.toLocaleLowerCase().includes(kw)) : allOptions

  function commit(next: string) {
    if (uncontrolled) setInternal(next)
    change?.(next)
    setOpen(false)
    setQuery('')
  }

  function handleTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setOpen(v => !v)
    }
  }

  function handleClear(e: ReactMouseEvent) {
    e.stopPropagation()
    e.preventDefault()
    commit('')
  }

  return <>
    {name && <input type="hidden" name={name} value={current} required={required} />}
    <button
      ref={triggerRef as React.RefObject<HTMLButtonElement>}
      id={controlId}
      type="button"
      value={current}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      data-open={open || undefined}
      data-placeholder={isPlaceholder || undefined}
      data-compact={compact || undefined}
      className="jx-select-trigger"
      onClick={() => { if (!disabled) { setOpen(v => !v); setQuery('') } }}
      onKeyDown={handleTriggerKeyDown}
    >
      <span className="jx-select-value">{displayLabel}</span>
      {clearable && !disabled && current !== '' && (
        <span
          role="button"
          tabIndex={-1}
          aria-label="清空选择"
          className="jx-select-clear"
          onClick={handleClear}
        >
          <X size={13} />
        </span>
      )}
      <ChevronDown size={15} className="jx-select-chevron" aria-hidden />
    </button>
    {open && portalTarget && createPortal(
      <div
        ref={popupRef}
        className="jx-select-popover"
        style={{
          top: `${pos.top}px`,
          left: `${pos.left}px`,
          minWidth: `${pos.minWidth}px`,
          maxHeight: `${pos.maxHeight}px`,
        }}
      >
        {showSearch && (
          <div className="jx-select-search">
            <Search size={13} aria-hidden />
            <input
              type="search"
              aria-label="筛选下拉选项"
              placeholder="搜索选项…"
              value={query}
              onChange={e => setQuery(e.target.value)}
              autoFocus
            />
          </div>
        )}
        <div role="listbox" aria-label={ariaLabel || '下拉选项'} className="jx-select-list">
          {filtered.length > 0 ? filtered.map(opt => {
            const active = opt.id === current
            return (
              <button
                key={opt.id || '__empty__'}
                type="button"
                role="option"
                aria-selected={active}
                disabled={opt.disabled}
                data-selected={active || undefined}
                className="jx-select-option"
                onClick={() => { if (!opt.disabled) commit(opt.id) }}
              >
                <span>{opt.name}</span>
                {active && <Check size={14} className="jx-select-check" aria-hidden />}
              </button>
            )
          }) : <div className="jx-select-empty">无匹配选项</div>}
        </div>
      </div>,
      portalTarget,
    )}
  </>
}

export function TreeSelectBox({
  id,
  name,
  value,
  defaultValue = '',
  change,
  nodes,
  rootOptionLabel,
  rootOptionValue = '',
  rootAsParent = false,
  placeholder = '请选择',
  disabled = false,
  required = false,
  clearable = false,
  ariaLabel,
}: {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  change?(value: string): void
  nodes: readonly TreeOptionNode[]
  /** 置顶根节点选项文案（如「根节点」「顶级节点」） */
  rootOptionLabel?: string
  /** 选中置顶根节点时产出的值，默认 '' */
  rootOptionValue?: string
  /** 是否将 rootOptionLabel 作为包裹所有顶层节点的父级根节点（可折叠展开） */
  rootAsParent?: boolean
  placeholder?: string
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  ariaLabel?: string
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const portalTarget = usePortalContainer() ?? (typeof document !== 'undefined' ? document.body : null)
  const uncontrolled = value === undefined
  const [internal, setInternal] = useState(defaultValue)
  const current = uncontrolled ? internal : value
  const [open, setOpen] = useState(false)
  const [closedIds, setClosedIds] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const { triggerRef, popupRef, pos } = useFloatingPopup(open, setOpen, 336)

  useFormResetSync(triggerRef, uncontrolled, defaultValue, setInternal)

  const nodeMap = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes])
  const childrenMap = useMemo(() => {
    const map = new Map<string | null, TreeOptionNode[]>()
    for (const node of nodes) {
      const parentKey = node.parentId && nodeMap.has(node.parentId) ? node.parentId : null
      map.set(parentKey, [...(map.get(parentKey) ?? []), node])
    }
    return map
  }, [nodes, nodeMap])

  const selectedNode = current && current !== rootOptionValue ? nodeMap.get(current) : undefined
  const isRootSelected = rootOptionLabel !== undefined && current === rootOptionValue
  const displayLabel = selectedNode
    ? selectedNode.name
    : isRootSelected
      ? rootOptionLabel
      : placeholder
  const isPlaceholder = !selectedNode && !isRootSelected

  const kw = query.trim().toLocaleLowerCase()
  const visibleSet = useMemo(() => {
    if (!kw) return null
    const keep = new Set<string>()
    for (const node of nodes) {
      if (node.name.toLocaleLowerCase().includes(kw)) {
        let cur: TreeOptionNode | undefined = node
        while (cur) {
          keep.add(cur.id)
          cur = cur.parentId ? nodeMap.get(cur.parentId) : undefined
        }
      }
    }
    return keep
  }, [kw, nodes, nodeMap])

  function commit(next: string) {
    if (uncontrolled) setInternal(next)
    change?.(next)
    setOpen(false)
    setQuery('')
  }

  function toggleExpand(nodeId: string, e: ReactMouseEvent) {
    e.stopPropagation()
    e.preventDefault()
    setClosedIds(prev => prev.includes(nodeId) ? prev.filter(x => x !== nodeId) : [...prev, nodeId])
  }

  function renderTreeBranch(parentId: string | null, depth: number, visited: Set<string>): ReactNode {
    const list = childrenMap.get(parentId) ?? []
    return list.map(node => {
      if (visited.has(node.id)) return null
      if (visibleSet && !visibleSet.has(node.id)) return null
      const nextVisited = new Set(visited)
      nextVisited.add(node.id)
      const kids = (childrenMap.get(node.id) ?? []).filter(c => !visibleSet || visibleSet.has(c.id))
      const hasChildren = kids.length > 0
      const expanded = kw ? true : !closedIds.includes(node.id)
      const active = node.id === current

      return (
        <li key={node.id} role="treeitem" aria-expanded={hasChildren ? expanded : undefined} aria-selected={active}>
          <div className="jx-tree-select-row" style={{ '--tree-select-depth': depth } as CSSProperties}>
            {hasChildren ? (
              <button
                type="button"
                className="jx-tree-select-caret"
                aria-label={(expanded ? '折叠 ' : '展开 ') + node.name}
                onClick={e => toggleExpand(node.id, e)}
              >
                <span className="jx-caret-triangle" data-expanded={expanded || undefined} aria-hidden />
              </button>
            ) : <span className="jx-tree-select-caret" aria-hidden />}
            <button
              type="button"
              disabled={node.disabled}
              data-selected={active || undefined}
              className="jx-tree-select-pill"
              onClick={() => { if (!node.disabled) commit(node.id) }}
            >
              {node.icon && <span className="jx-tree-select-icon" aria-hidden>{node.icon}</span>}
              <span>{node.name}</span>
              {node.badge && <small className="jx-tree-select-badge">{node.badge}</small>}
            </button>
          </div>
          {hasChildren && expanded && (
            <ul role="group" className="jx-tree-select-group">
              {renderTreeBranch(node.id, depth + 1, nextVisited)}
            </ul>
          )}
        </li>
      )
    })
  }

  const rootChildren = (childrenMap.get(null) ?? []).filter(c => !visibleSet || visibleSet.has(c.id))
  const rootExpanded = kw ? true : !closedIds.includes('__TREE_ROOT__')

  return <>
    {name && <input type="hidden" name={name} value={current} required={required} />}
    <div ref={triggerRef as React.RefObject<HTMLDivElement>} className="jx-tree-trigger-host">
      {open ? (
        <div className="jx-select-trigger jx-tree-search-trigger" data-open="true">
          <input
            id={controlId}
            type="text"
            className="jx-tree-inline-input"
            aria-label={ariaLabel}
            value={query}
            placeholder={displayLabel}
            autoFocus
            onChange={e => setQuery(e.target.value)}
          />
          <Search size={14} className="jx-select-chevron" aria-hidden />
        </div>
      ) : (
        <button
          id={controlId}
          type="button"
          value={current}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup="tree"
          aria-expanded={open}
          data-placeholder={isPlaceholder || undefined}
          className="jx-select-trigger"
          onClick={() => { if (!disabled) { setOpen(true); setQuery('') } }}
          onKeyDown={e => {
            if (!disabled && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              setOpen(true)
            }
          }}
        >
          <span className="jx-select-value">{displayLabel}</span>
          {clearable && !disabled && current !== '' && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="清空选择"
              className="jx-select-clear"
              onClick={e => { e.stopPropagation(); e.preventDefault(); commit('') }}
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown size={15} className="jx-select-chevron" aria-hidden />
        </button>
      )}
    </div>
    {open && portalTarget && createPortal(
      <div
        ref={popupRef}
        className="jx-select-popover jx-tree-select-popover"
        style={{
          top: `${pos.top}px`,
          left: `${pos.left}px`,
          minWidth: `${pos.minWidth}px`,
          maxHeight: `${pos.maxHeight}px`,
        }}
      >
        <ul role="tree" aria-label={ariaLabel || '树形选项'} className="jx-tree-select-list">
          {rootOptionLabel !== undefined && rootAsParent ? (
            <li role="treeitem" aria-expanded={rootChildren.length > 0 ? rootExpanded : undefined} aria-selected={isRootSelected}>
              <div className="jx-tree-select-row" style={{ '--tree-select-depth': 0 } as CSSProperties}>
                {rootChildren.length > 0 ? (
                  <button
                    type="button"
                    className="jx-tree-select-caret"
                    aria-label={(rootExpanded ? '折叠 ' : '展开 ') + rootOptionLabel}
                    onClick={e => toggleExpand('__TREE_ROOT__', e)}
                  >
                    <span className="jx-caret-triangle" data-expanded={rootExpanded || undefined} aria-hidden />
                  </button>
                ) : <span className="jx-tree-select-caret" aria-hidden />}
                <button
                  type="button"
                  data-selected={isRootSelected || undefined}
                  className="jx-tree-select-pill"
                  onClick={() => commit(rootOptionValue)}
                >
                  <span>{rootOptionLabel}</span>
                </button>
              </div>
              {rootChildren.length > 0 && rootExpanded && (
                <ul role="group" className="jx-tree-select-group">
                  {renderTreeBranch(null, 1, new Set())}
                </ul>
              )}
            </li>
          ) : (
            <>
              {rootOptionLabel !== undefined && (!kw || rootOptionLabel.toLocaleLowerCase().includes(kw)) && (
                <li role="treeitem" aria-selected={isRootSelected}>
                  <div className="jx-tree-select-row" style={{ '--tree-select-depth': 0 } as CSSProperties}>
                    <span className="jx-tree-select-caret" aria-hidden />
                    <button
                      type="button"
                      data-selected={isRootSelected || undefined}
                      className="jx-tree-select-pill"
                      onClick={() => commit(rootOptionValue)}
                    >
                      <span>{rootOptionLabel}</span>
                    </button>
                  </div>
                </li>
              )}
              {renderTreeBranch(null, 0, new Set())}
            </>
          )}
          {nodes.length === 0 && rootOptionLabel === undefined && (
            <li className="jx-select-empty">暂无可选节点</li>
          )}
          {kw && visibleSet && visibleSet.size === 0 && (!rootOptionLabel || !rootOptionLabel.toLocaleLowerCase().includes(kw)) && (
            <li className="jx-select-empty">无匹配节点</li>
          )}
        </ul>
      </div>,
      portalTarget,
    )}
  </>
}

const WEEKDAYS_CN = ['一', '二', '三', '四', '五', '六', '日'] as const

function parseIsoDate(raw: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim())
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return { y, m, d }
}

function formatIsoDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function buildCalendarCells(year: number, month: number) {
  // month: 1..12; Monday = 0 .. Sunday = 6
  const firstDayWeek = (new Date(year, month - 1, 1).getDay() + 6) % 7
  const daysInCurrent = new Date(year, month, 0).getDate()
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const daysInPrev = new Date(prevYear, prevMonth, 0).getDate()
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1

  const cells: { y: number; m: number; d: number; outside: boolean; iso: string }[] = []
  for (let i = firstDayWeek - 1; i >= 0; i--) {
    const d = daysInPrev - i
    cells.push({ y: prevYear, m: prevMonth, d, outside: true, iso: formatIsoDate(prevYear, prevMonth, d) })
  }
  for (let d = 1; d <= daysInCurrent; d++) {
    cells.push({ y: year, m: month, d, outside: false, iso: formatIsoDate(year, month, d) })
  }
  while (cells.length < 42) {
    const d = cells.length - (firstDayWeek + daysInCurrent) + 1
    cells.push({ y: nextYear, m: nextMonth, d, outside: true, iso: formatIsoDate(nextYear, nextMonth, d) })
  }
  return cells
}

export function DatePickerBox({
  id,
  name,
  value,
  defaultValue = '',
  change,
  placeholder = '请选择',
  disabled = false,
  required = false,
  clearable = true,
  ariaLabel,
}: {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  change?(value: string): void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  ariaLabel?: string
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const portalTarget = usePortalContainer() ?? (typeof document !== 'undefined' ? document.body : null)
  const uncontrolled = value === undefined
  const [internal, setInternal] = useState(defaultValue)
  const current = uncontrolled ? internal : value
  const [open, setOpen] = useState(false)

  const today = useMemo(() => {
    const now = new Date()
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate(), iso: formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate()) }
  }, [])

  const parsed = parseIsoDate(current)
  const [viewYear, setViewYear] = useState(parsed?.y ?? today.y)
  const [viewMonth, setViewMonth] = useState(parsed?.m ?? today.m)
  const { triggerRef, popupRef, pos } = useFloatingPopup(open, setOpen, 348)

  useFormResetSync(triggerRef, uncontrolled, defaultValue, setInternal)

  function openCalendar() {
    if (disabled) return
    const p = parseIsoDate(current)
    setViewYear(p?.y ?? today.y)
    setViewMonth(p?.m ?? today.m)
    setOpen(v => !v)
  }

  function commit(nextIso: string) {
    if (uncontrolled) setInternal(nextIso)
    change?.(nextIso)
    setOpen(false)
  }

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth - 1 + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth() + 1)
  }

  const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth])

  return <>
    {name && <input type="hidden" name={name} value={current} required={required} />}
    <button
      ref={triggerRef as React.RefObject<HTMLButtonElement>}
      id={controlId}
      type="button"
      value={current}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-open={open || undefined}
      data-placeholder={!current || undefined}
      className="jx-select-trigger jx-date-trigger"
      onClick={openCalendar}
      onKeyDown={e => {
        if (!disabled && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          openCalendar()
        }
      }}
    >
      <span className="jx-select-value">{current || placeholder}</span>
      {clearable && !disabled && current !== '' && (
        <span
          role="button"
          tabIndex={-1}
          aria-label="清空日期"
          className="jx-select-clear"
          onClick={e => { e.stopPropagation(); e.preventDefault(); commit('') }}
        >
          <X size={13} />
        </span>
      )}
      <CalendarIcon size={15} className="jx-date-icon" aria-hidden />
    </button>
    {open && portalTarget && createPortal(
      <div
        ref={popupRef}
        role="dialog"
        aria-label={(ariaLabel ? ariaLabel + ' ' : '') + '日历选择'}
        className="jx-select-popover jx-calendar-popover"
        style={{
          top: `${pos.top}px`,
          left: `${pos.left}px`,
        }}
      >
        <div className="jx-calendar-header">
          <div className="jx-calendar-nav-pair">
            <button type="button" className="jx-calendar-nav-btn" aria-label="上一年" onClick={() => setViewYear(y => y - 1)}>
              <ChevronsLeft size={15} />
            </button>
            <button type="button" className="jx-calendar-nav-btn" aria-label="上一月" onClick={() => shiftMonth(-1)}>
              <ChevronLeft size={15} />
            </button>
          </div>
          <strong className="jx-calendar-title">{viewYear}年 {viewMonth}月</strong>
          <div className="jx-calendar-nav-pair">
            <button type="button" className="jx-calendar-nav-btn" aria-label="下一月" onClick={() => shiftMonth(1)}>
              <ChevronRight size={15} />
            </button>
            <button type="button" className="jx-calendar-nav-btn" aria-label="下一年" onClick={() => setViewYear(y => y + 1)}>
              <ChevronsRight size={15} />
            </button>
          </div>
        </div>

        <div className="jx-calendar-weekdays" aria-hidden>
          {WEEKDAYS_CN.map(day => <span key={day}>{day}</span>)}
        </div>

        <div className="jx-calendar-grid" role="grid" aria-label={`${viewYear}年${viewMonth}月`}>
          {cells.map(cell => {
            const isSelected = cell.iso === current
            const isToday = cell.iso === today.iso
            return (
              <button
                key={cell.iso}
                type="button"
                aria-label={cell.iso}
                aria-pressed={isSelected}
                data-outside={cell.outside || undefined}
                data-today={isToday || undefined}
                data-selected={isSelected || undefined}
                className="jx-calendar-day"
                onClick={() => commit(cell.iso)}
              >
                {cell.d}
              </button>
            )
          })}
        </div>

        <div className="jx-calendar-footer">
          <button type="button" className="jx-calendar-today-btn" onClick={() => commit(today.iso)}>
            今天
          </button>
        </div>
      </div>,
      portalTarget,
    )}
  </>
}
