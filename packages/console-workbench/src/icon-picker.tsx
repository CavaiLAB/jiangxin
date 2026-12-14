import {
  useEffect, useId, useMemo, useRef, useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { usePortalContainer } from '@jx/ui-kit'
import {
  AppWindow, BarChart3, Bell, BookOpen, Bot, Boxes, Building2, ChevronLeft, ChevronRight,
  Cpu, Database, ExternalLink, FileClock, FileCode2, Folder, Globe2, House, IdCard,
  KeyRound, Layers3, LayoutDashboard, LayoutGrid, Lock, Network, Plug, Plus,
  RefreshCw, Search, Send, Server, Settings, ShieldCheck, SlidersHorizontal,
  Sparkles, Terminal, UsersRound, Workflow, X, type LucideIcon,
} from 'lucide-react'

interface IconifyDataset {
  prefix: string
  width?: number
  height?: number
  icons: Record<string, { body: string; width?: number; height?: number }>
}

export const LUCIDE_ICON_CATALOG: readonly { id: string; label: string; Icon: LucideIcon }[] = [
  { id: 'LayoutDashboard', label: '控制台', Icon: LayoutDashboard },
  { id: 'House', label: '首页', Icon: House },
  { id: 'Bot', label: '智能中心', Icon: Bot },
  { id: 'Sparkles', label: '模型增强', Icon: Sparkles },
  { id: 'Boxes', label: '应用模块', Icon: Boxes },
  { id: 'Database', label: '数据中心', Icon: Database },
  { id: 'Layers3', label: '集成中心', Icon: Layers3 },
  { id: 'Send', label: '推送服务', Icon: Send },
  { id: 'RefreshCw', label: '同步配置', Icon: RefreshCw },
  { id: 'Settings', label: '系统设置', Icon: Settings },
  { id: 'ShieldCheck', label: '系统权限', Icon: ShieldCheck },
  { id: 'Network', label: '组织架构', Icon: Network },
  { id: 'UsersRound', label: '用户管理', Icon: UsersRound },
  { id: 'IdCard', label: '岗位身份', Icon: IdCard },
  { id: 'KeyRound', label: '认证密钥', Icon: KeyRound },
  { id: 'Lock', label: '权限管控', Icon: Lock },
  { id: 'SlidersHorizontal', label: '动作策略', Icon: SlidersHorizontal },
  { id: 'Folder', label: '目录分类', Icon: Folder },
  { id: 'FileCode2', label: '功能页面', Icon: FileCode2 },
  { id: 'FileClock', label: '审计日志', Icon: FileClock },
  { id: 'Bell', label: '消息通知', Icon: Bell },
  { id: 'AppWindow', label: '门户工作台', Icon: AppWindow },
  { id: 'Plug', label: '连接插件', Icon: Plug },
  { id: 'Workflow', label: '协同流程', Icon: Workflow },
  { id: 'Cpu', label: '算力节点', Icon: Cpu },
  { id: 'BarChart3', label: '数据报表', Icon: BarChart3 },
  { id: 'Globe2', label: '站点门户', Icon: Globe2 },
  { id: 'ExternalLink', label: '外部链接', Icon: ExternalLink },
  { id: 'Building2', label: '企业空间', Icon: Building2 },
  { id: 'Server', label: '主机集群', Icon: Server },
  { id: 'Terminal', label: '运维命令', Icon: Terminal },
  { id: 'BookOpen', label: '文档手册', Icon: BookOpen },
]

const FEATURED_BI_ICONS = [
  'grid-fill', 'grid-1x2-fill', 'house-door-fill', 'speedometer2', 'cpu-fill',
  'robot', 'boxes', 'box-seam-fill', 'hdd-stack-fill', 'database-fill',
  'diagram-3-fill', 'building-fill', 'people-fill', 'person-badge-fill', 'person-gear',
  'shield-lock-fill', 'shield-check', 'key-fill', 'lock-fill', 'gear-fill',
  'sliders', 'folder-fill', 'file-earmark-code-fill', 'journal-text', 'bell-fill',
  'send-fill', 'arrow-repeat', 'plug-fill', 'bar-chart-fill', 'pie-chart-fill',
  'globe2', 'box-arrow-up-right', 'terminal-fill', 'cloud-check-fill', 'layers-fill', 'kanban-fill',
] as const

const FEATURED_SIMPLE_ICONS = [
  'openai', 'anthropic', 'ollama', 'huggingface', 'nvidia', 'google',
  'github', 'gitlab', 'docker', 'kubernetes', 'postgresql', 'redis',
  'mysql', 'mongodb', 'clickhouse', 'apachekafka', 'rabbitmq', 'elasticsearch',
  'prometheus', 'grafana', 'cloudflare', 'nginx', 'caddy', 'traefikproxy',
  'linux', 'ubuntu', 'apple', 'wechat', 'alipay', 'mqtt',
  'ros', 'python', 'typescript', 'dotnet', 'go', 'rust',
] as const

const CN_SEARCH_SYNONYMS: readonly [string, string[]][] = [
  ['首页', ['house', 'home']],
  ['控制台', ['speedometer', 'grid', 'dashboard']],
  ['菜单', ['grid', 'list', 'menu', 'kanban']],
  ['智能', ['robot', 'cpu', 'stars', 'magic', 'openai', 'anthropic', 'ollama']],
  ['模型', ['box', 'boxes', 'cpu', 'huggingface', 'nvidia']],
  ['数据', ['database', 'hdd', 'server', 'table', 'postgresql', 'redis']],
  ['设置', ['gear', 'sliders', 'wrench', 'tools']],
  ['权限', ['shield', 'lock', 'key', 'person-lock']],
  ['安全', ['shield', 'lock', 'key']],
  ['用户', ['person', 'people']],
  ['组织', ['diagram', 'building', 'buildings']],
  ['岗位', ['person-badge', 'award', 'briefcase']],
  ['角色', ['person-gear', 'person-check', 'shield']],
  ['目录', ['folder', 'collection']],
  ['文件', ['file', 'journal', 'book']],
  ['消息', ['bell', 'chat', 'envelope', 'send', 'wechat']],
  ['推送', ['send', 'broadcast', 'bell']],
  ['同步', ['arrow-repeat', 'arrow-left-right', 'cloud-arrow']],
  ['报表', ['bar-chart', 'pie-chart', 'graph']],
  ['外链', ['box-arrow-up-right', 'link', 'globe']],
  ['插件', ['plug', 'puzzle']],
  ['终端', ['terminal', 'code']],
  ['微信', ['wechat']],
  ['支付宝', ['alipay']],
  ['容器', ['docker', 'kubernetes']],
  ['英伟达', ['nvidia']],
]

let biCache: IconifyDataset | null = null
let siCache: IconifyDataset | null = null
let biPromise: Promise<IconifyDataset> | null = null
let siPromise: Promise<IconifyDataset> | null = null

function loadBiDataset(): Promise<IconifyDataset> {
  if (biCache) return Promise.resolve(biCache)
  if (!biPromise) {
    biPromise = import('@iconify-json/bi/icons.json').then(mod => {
      biCache = (mod.default ?? mod) as IconifyDataset
      return biCache
    })
  }
  return biPromise
}

function loadSiDataset(): Promise<IconifyDataset> {
  if (siCache) return Promise.resolve(siCache)
  if (!siPromise) {
    siPromise = import('@iconify-json/simple-icons/icons.json').then(mod => {
      siCache = (mod.default ?? mod) as IconifyDataset
      return siCache
    })
  }
  return siPromise
}

function expandSearchTerms(rawQuery: string): string[] {
  const q = rawQuery.trim().toLocaleLowerCase()
  if (!q) return []
  const terms = new Set<string>([q])
  for (const [cn, enList] of CN_SEARCH_SYNONYMS) {
    if (cn.includes(q) || q.includes(cn)) {
      for (const en of enList) terms.add(en)
    }
  }
  return [...terms]
}

function IconifySvg({
  dataset,
  name,
  size,
}: {
  dataset: IconifyDataset
  name: string
  size: number
}) {
  const icon = dataset.icons[name]
  if (!icon) return <FileCode2 size={size} className="jx-theme-icon" aria-hidden />
  const w = icon.width ?? dataset.width ?? 16
  const h = icon.height ?? dataset.height ?? 16
  // body 严格取自构建期静态白名单包 @iconify-json/bi 或 @iconify-json/simple-icons，不接受任意外部字符串
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${w} ${h}`}
      fill="currentColor"
      className="jx-theme-icon"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  )
}

export function MenuIconGraphic({
  iconName,
  size = 15,
}: {
  iconName?: string | null
  size?: number
}) {
  const raw = (iconName ?? '').trim()
  const isBi = raw.startsWith('bi:')
  const isSi = raw.startsWith('simple-icons:')
  const [, forceTick] = useState(0)

  useEffect(() => {
    let alive = true
    if (isBi && !biCache) {
      void loadBiDataset().then(() => { if (alive) forceTick(t => t + 1) })
    } else if (isSi && !siCache) {
      void loadSiDataset().then(() => { if (alive) forceTick(t => t + 1) })
    }
    return () => { alive = false }
  }, [isBi, isSi, raw])

  if (isBi) {
    const slug = raw.slice(3)
    if (!biCache) return <span style={{ width: size, height: size, display: 'inline-block' }} aria-hidden />
    return <IconifySvg dataset={biCache} name={slug} size={size} />
  }
  if (isSi) {
    const slug = raw.slice('simple-icons:'.length)
    if (!siCache) return <span style={{ width: size, height: size, display: 'inline-block' }} aria-hidden />
    return <IconifySvg dataset={siCache} name={slug} size={size} />
  }

  const cleanName = raw.startsWith('lucide:') ? raw.slice(7) : raw
  const entry = cleanName ? LUCIDE_ICON_CATALOG.find(item => item.id.toLowerCase() === cleanName.toLowerCase()) : undefined
  const IconComp = entry?.Icon ?? FileCode2
  return <IconComp size={size} className="jx-theme-icon" aria-hidden />
}

export function renderMenuIcon(iconName?: string | null, size = 15): ReactNode {
  return <MenuIconGraphic iconName={iconName} size={size} />
}

type IconSourceTab = 'bi' | 'simple-icons' | 'lucide'
type BiStyleFilter = 'all' | 'fill' | 'outline'
const PAGE_SIZE = 40

export function IconPickerBox({
  id,
  value,
  change,
  placeholder = '请选择',
  variant = 'input',
}: {
  id?: string
  value: string
  change(icon: string): void
  placeholder?: string
  variant?: 'input' | 'tile'
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const portalTarget = usePortalContainer() ?? (typeof document !== 'undefined' ? document.body : null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popupRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [hoveredIcon, setHoveredIcon] = useState<string>('')
  const [tab, setTab] = useState<IconSourceTab>(() =>
    value.startsWith('simple-icons:') ? 'simple-icons' : (value && !value.startsWith('bi:') ? 'lucide' : 'bi'))
  const [biStyle, setBiStyle] = useState<BiStyleFilter>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [biData, setBiData] = useState<IconifyDataset | null>(() => biCache)
  const [siData, setSiData] = useState<IconifyDataset | null>(() => siCache)

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  useEffect(() => {
    if (!open) return
    let alive = true
    if (tab === 'bi' && !biData) {
      void loadBiDataset().then(d => { if (alive) setBiData(d) })
    } else if (tab === 'simple-icons' && !siData) {
      void loadSiDataset().then(d => { if (alive) setSiData(d) })
    }
    return () => { alive = false }
  }, [open, tab, biData, siData])

  const terms = useMemo(() => expandSearchTerms(query), [query])

  const biList = useMemo(() => {
    if (!biData) return []
    const allKeys = Object.keys(biData.icons)
    const featuredSet = new Set<string>(FEATURED_BI_ICONS)
    const ordered = [
      ...FEATURED_BI_ICONS.filter(k => biData.icons[k]),
      ...allKeys.filter(k => !featuredSet.has(k)),
    ]
    return ordered.filter(k => {
      if (biStyle === 'fill' && !k.endsWith('-fill')) return false
      if (biStyle === 'outline' && k.endsWith('-fill')) return false
      if (!terms.length) return true
      return terms.some(t => k.includes(t))
    })
  }, [biData, biStyle, terms])

  const siList = useMemo(() => {
    if (!siData) return []
    const allKeys = Object.keys(siData.icons)
    const featuredSet = new Set<string>(FEATURED_SIMPLE_ICONS)
    const ordered = [
      ...FEATURED_SIMPLE_ICONS.filter(k => siData.icons[k]),
      ...allKeys.filter(k => !featuredSet.has(k)),
    ]
    if (!terms.length) return ordered
    return ordered.filter(k => terms.some(t => k.includes(t)))
  }, [siData, terms])

  const lucideList = useMemo(() => {
    if (!terms.length) return LUCIDE_ICON_CATALOG
    return LUCIDE_ICON_CATALOG.filter(item => {
      const hay = (item.label + ' ' + item.id).toLocaleLowerCase()
      return terms.some(t => hay.includes(t))
    })
  }, [terms])

  const totalCount = tab === 'bi' ? biList.length : tab === 'simple-icons' ? siList.length : lucideList.length
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)

  const displayValueText = (() => {
    if (!value) return placeholder
    if (value.startsWith('bi:')) return value.slice(3)
    if (value.startsWith('simple-icons:')) return value.slice('simple-icons:'.length)
    const hit = LUCIDE_ICON_CATALOG.find(i => i.id.toLowerCase() === value.toLowerCase())
    return hit ? `${hit.label} (${hit.id})` : value
  })()

  function selectIcon(nextId: string) {
    change(nextId)
    setOpen(false)
    setQuery('')
    setHoveredIcon('')
  }

  const previewTarget = hoveredIcon || value

  return <div className={variant === 'tile' ? 'jx-icon-picker-tile-wrap' : 'jx-icon-picker-row'}>
    {variant === 'tile' ? (
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        value={value}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-open={open || undefined}
        data-filled={Boolean(value) || undefined}
        className="jx-app-icon-tile-trigger"
        title={value ? `当前图标：${displayValueText}（点击更换）` : placeholder}
        onClick={() => { setOpen(v => !v); setQuery(''); setPage(0); setHoveredIcon('') }}
      >
        {value ? (
          <span className="jx-app-icon-tile-preview" aria-hidden>
            <MenuIconGraphic iconName={value} size={28} />
          </span>
        ) : (
          <Plus size={22} aria-hidden />
        )}
      </button>
    ) : (
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        value={value}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-open={open || undefined}
        data-placeholder={!value || undefined}
        className="jx-select-trigger jx-icon-picker-trigger"
        onClick={() => { setOpen(v => !v); setQuery(''); setPage(0); setHoveredIcon('') }}
      >
        {value ? (
          <span className="jx-icon-selected-preview">
            <MenuIconGraphic iconName={value} size={16} />
            <span>{displayValueText}</span>
          </span>
        ) : (
          <span className="jx-select-value">{placeholder}</span>
        )}
        <span className="jx-icon-trigger-addon" aria-hidden>
          <LayoutGrid size={13} />
          <span>选择</span>
        </span>
      </button>
    )}

    {open && portalTarget && createPortal(
      <div
        className="jx-icon-modal-backdrop"
        onMouseDown={e => {
          if (e.target === e.currentTarget) setOpen(false)
        }}
      >
        <div
          ref={popupRef}
          role="dialog"
          aria-modal="true"
          aria-label="选择菜单图标"
          className="jx-icon-modal-card"
        >
          <div className="jx-icon-modal-header">
            <div className="jx-icon-modal-title-group">
              <strong>选择图标</strong>
              <div className="jx-icon-header-search">
                <Search size={14} aria-hidden />
                <input
                  type="search"
                  aria-label="搜索图标"
                  placeholder={tab === 'simple-icons' ? '搜索品牌（如 github / openai / 微信）' : '搜索图标（支持中英文，如 权限 / grid）'}
                  value={query}
                  onChange={e => { setQuery(e.target.value); setPage(0) }}
                  autoFocus
                />
                {query && (
                  <button
                    type="button"
                    className="jx-icon-search-clear"
                    aria-label="清空图标搜索"
                    onClick={() => { setQuery(''); setPage(0) }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              className="jx-icon-modal-close"
              aria-label="关闭图标选择"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="jx-icon-subbar">
            <div className="jx-icon-pack-tabs" role="tablist" aria-label="图标库分类">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'bi'}
                data-active={tab === 'bi' || undefined}
                onClick={() => { setTab('bi'); setPage(0) }}
              >
                Bootstrap 通用
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'simple-icons'}
                data-active={tab === 'simple-icons' || undefined}
                onClick={() => { setTab('simple-icons'); setPage(0) }}
              >
                Simple 品牌
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'lucide'}
                data-active={tab === 'lucide' || undefined}
                onClick={() => { setTab('lucide'); setPage(0) }}
              >
                系统精选
              </button>
            </div>

            {tab === 'bi' && (
              <div className="jx-icon-style-pills" role="group" aria-label="图标风格">
                {([
                  { id: 'all', label: '全部' },
                  { id: 'fill', label: '实心' },
                  { id: 'outline', label: '描边' },
                ] as const).map(s => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={biStyle === s.id}
                    onClick={() => { setBiStyle(s.id); setPage(0) }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            className="jx-icon-grid jx-icon-grid-8"
            onMouseLeave={() => setHoveredIcon('')}
          >
            {tab === 'bi' && (
              !biData ? (
                <div className="jx-select-empty jx-grid-full">正在加载 Bootstrap Icons…</div>
              ) : biList.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map(slug => {
                const fullId = `bi:${slug}`
                const active = value === fullId
                return (
                  <button
                    key={fullId}
                    type="button"
                    data-selected={active || undefined}
                    aria-label={fullId}
                    title={slug}
                    className="jx-icon-box-btn"
                    onMouseEnter={() => setHoveredIcon(fullId)}
                    onFocus={() => setHoveredIcon(fullId)}
                    onClick={() => selectIcon(fullId)}
                  >
                    <IconifySvg dataset={biData} name={slug} size={22} />
                  </button>
                )
              })
            )}

            {tab === 'simple-icons' && (
              !siData ? (
                <div className="jx-select-empty jx-grid-full">正在加载 Simple Icons…</div>
              ) : siList.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map(slug => {
                const fullId = `simple-icons:${slug}`
                const active = value === fullId
                return (
                  <button
                    key={fullId}
                    type="button"
                    data-selected={active || undefined}
                    aria-label={fullId}
                    title={slug}
                    className="jx-icon-box-btn"
                    onMouseEnter={() => setHoveredIcon(fullId)}
                    onFocus={() => setHoveredIcon(fullId)}
                    onClick={() => selectIcon(fullId)}
                  >
                    <IconifySvg dataset={siData} name={slug} size={21} />
                  </button>
                )
              })
            )}

            {tab === 'lucide' && lucideList.map(item => {
              const active = item.id.toLowerCase() === value.toLowerCase()
              return (
                <button
                  key={item.id}
                  type="button"
                  data-selected={active || undefined}
                  aria-label={`${item.label} ${item.id}`}
                  title={`${item.label} (${item.id})`}
                  className="jx-icon-tile"
                  onMouseEnter={() => setHoveredIcon(item.id)}
                  onFocus={() => setHoveredIcon(item.id)}
                  onClick={() => selectIcon(item.id)}
                >
                  <item.Icon size={20} className="jx-theme-icon" aria-hidden />
                  <span>{item.label}</span>
                </button>
              )
            })}

            {((tab === 'bi' && biData && !biList.length) ||
              (tab === 'simple-icons' && siData && !siList.length) ||
              (tab === 'lucide' && !lucideList.length)) && (
              <div className="jx-select-empty jx-grid-full">无匹配图标</div>
            )}
          </div>

          <div className="jx-icon-modal-footer">
            <div className="jx-icon-preview-chip">
              {previewTarget ? (
                <>
                  <MenuIconGraphic iconName={previewTarget} size={15} />
                  <code>{previewTarget}</code>
                </>
              ) : (
                <span className="jx-muted">悬停预览，点击图标即可选中</span>
              )}
              {value && (
                <button
                  type="button"
                  className="jx-clear-link"
                  onClick={() => { change(''); setHoveredIcon('') }}
                >
                  清空
                </button>
              )}
            </div>

            <div className="jx-icon-pager-controls">
              <span>共 {totalCount} 个{totalPages > 1 ? ` · ${safePage + 1}/${totalPages} 页` : ''}</span>
              {totalPages > 1 && (
                <div className="jx-calendar-nav-pair">
                  <button
                    type="button"
                    className="jx-icon-page-btn"
                    aria-label="图标上一页"
                    disabled={safePage === 0}
                    onClick={() => setPage(p => Math.max(0, p - 1))}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    type="button"
                    className="jx-icon-page-btn"
                    aria-label="图标下一页"
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>,
      portalTarget,
    )}
  </div>
}
