import { isRequestAborted } from '@jx/platform/contracts'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import { BellRing, X } from 'lucide-react'
import { notificationStreamPath, RequestError, type ConsoleNotification, type NotificationCategory, type Notifications, type OperationsApi } from './api'
import { Badge, errorMessage, formatDate, required, Segments, useAction } from './pages/workbench'
import type { ConsoleRoute } from './console-route'

const empty: Notifications = { items: [], unreadCount: 0, rules: [] }
const syncInterval = 30_000
export const notificationCategories = { approval: '入组审批', org: '组织与权限', security: '安全审计' } satisfies Record<NotificationCategory, string>
const filters = [{ id: 'all', label: '全部' }, ...Object.entries(notificationCategories).map(([id, label]) => ({ id: id as NotificationCategory, label }))] as const

function useNotificationFeed(api: Partial<OperationsApi>, onError: (error: unknown) => void) {
  const [data, setData] = useState(empty)
  const [toast, setToast] = useState<ConsoleNotification | null>(null)
  const [sequence, setSequence] = useState(0)
  const [error, setError] = useState('')
  const seen = useRef(new Set<string>())
  const awaitingSync = useRef(new Map<string, { item: ConsoleNotification; expires: number }>())
  const mounted = useRef(false)
  const hydrated = useRef(false)
  const inFlight = useRef<AbortController | null>(null)
  const refresh = useCallback(async () => {
    if (!api.notifications || !mounted.current) return
    inFlight.current?.abort()
    const abort = new AbortController()
    inFlight.current = abort
    try {
      const result = await api.notifications({ limit: 50 }, abort.signal)
      if (abort.signal.aborted) return
      const ids = new Set(result.items.map(item => item.id))
      const local = []
      for (const [id, pending] of awaitingSync.current) {
        if (ids.has(id) || pending.expires < Date.now()) awaitingSync.current.delete(id)
        else local.push(pending.item)
      }
      const fresh = result.items.filter(item => !item.isRead && !seen.current.has(item.id))
      for (const item of result.items) seen.current.add(item.id)
      if (hydrated.current && fresh.length) { setToast(fresh[0]!); setSequence(value => value + 1) }
      hydrated.current = true
      setData({
        ...result,
        unreadCount: result.unreadCount + local.filter(item => !item.isRead).length,
        items: [...local, ...result.items].slice(0, 50),
      })
      setError('')
    } catch (cause) {
      if (isRequestAborted(cause, abort.signal)) return
      if (cause instanceof RequestError && (cause.status === 401 || cause.status === 403)) {
        awaitingSync.current.clear()
        setData(empty); setToast(null)
      }
      setError(errorMessage(cause)); onError(cause)
    }
  }, [api, onError])

  const push = useCallback((item: ConsoleNotification) => {
    if (!mounted.current) return
    if (!seen.current.has(item.id)) {
      seen.current.add(item.id)
      awaitingSync.current.set(item.id, { item, expires: Date.now() + syncInterval })
      if (awaitingSync.current.size > 50) awaitingSync.current.delete(awaitingSync.current.keys().next().value!)
      setData(previous => ({
        ...previous, unreadCount: previous.unreadCount + Number(!item.isRead),
        items: [item, ...previous.items.filter(entry => entry.id !== item.id)].slice(0, 50),
      }))
      if (!item.isRead) setToast(item)
      setSequence(value => value + 1)
    }
    void refresh()
  }, [refresh])

  useEffect(() => {
    mounted.current = true
    if (!api.notifications) return () => { mounted.current = false }
    void refresh()
    const timer = setInterval(() => void refresh(), syncInterval)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    let stream: EventSource | null = null
    try {
      if (typeof EventSource !== 'undefined') stream = new EventSource(notificationStreamPath)
    } catch { /* 浏览器限制事件流时继续定期同步。 */ }
    stream?.addEventListener('connected', onFocus)
    stream?.addEventListener('access-revoked', () => {
      stream?.close()
      inFlight.current?.abort()
      awaitingSync.current.clear()
      setData(empty); setToast(null); setError('当前身份无权读取消息。')
    })
    stream?.addEventListener('notification', event => {
      try {
        const item: ConsoleNotification = JSON.parse((event as MessageEvent<string>).data)
        if (typeof item?.id === 'string' && typeof item.title === 'string' && typeof item.body === 'string'
          && Object.hasOwn(notificationCategories, item.category) && typeof item.isRead === 'boolean') push(item)
      } catch { /* 断线或事件无效时由定期同步补齐。 */ }
    })
    return () => {
      mounted.current = false
      inFlight.current?.abort()
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      stream?.close()
    }
  }, [api, push, refresh])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(timer)
  }, [toast])

  async function markRead(id?: string) {
    if (id) await required(api.readNotification)(id)
    else await required(api.readAllNotifications)()
    if (!mounted.current) return
    if (id) awaitingSync.current.delete(id)
    else awaitingSync.current.clear()
    setData(previous => {
      const marked = id ? previous.items.filter(item => item.id === id && !item.isRead).length : previous.unreadCount
      return { ...previous, unreadCount: Math.max(0, previous.unreadCount - marked),
        items: previous.items.map(item => !id || item.id === id ? { ...item, isRead: true } : item) }
    })
    await refresh()
  }
  return { data, error, toast, closeToast: () => setToast(null), sequence, refresh, push, markRead }
}

type Feed = ReturnType<typeof useNotificationFeed>
const NotificationContext = createContext<Feed | null>(null)
export function NotificationProvider({ api, onError, children }: { api: Partial<OperationsApi>; onError(error: unknown): void; children: ReactNode }) {
  return <NotificationContext.Provider value={useNotificationFeed(api, onError)}>{children}</NotificationContext.Provider>
}
export function useNotifications() { return useContext(NotificationContext) }

export function MessageDrawer({ open, close, openItem, onError }: {
  open: boolean; close(): void; openItem(item: ConsoleNotification): void; onError(error: unknown): void
}) {
  const feed = useNotifications()
  const [category, setCategory] = useState<NotificationCategory | 'all'>('all')
  const [unread, setUnread] = useState(false)
  const [search, setSearch] = useState('')
  const { run, error, busy } = useAction(onError)
  const keyword = search.trim().toLocaleLowerCase()
  const items = (feed?.data.items ?? []).filter(item => (category === 'all' || category === item.category)
    && (!unread || !item.isRead) && (item.title + ' ' + item.body).toLocaleLowerCase().includes(keyword))
  return <Drawer open={open} onClose={close} title="消息通知" closeLabel="关闭消息通知" width="min(460px, 96vw)">
    <div className="jx-message-drawer jx-work-form">
      <input type="search" aria-label="搜索消息" placeholder="搜索标题或内容" value={search} onChange={e => setSearch(e.target.value)} />
      <Segments label="消息类别" options={filters} value={category} change={setCategory} />
      <div className="jx-tools jx-message-actions">
        <label><input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} />仅显示未读</label>
        <Button size="sm" variant="ghost" disabled={busy || !feed?.data.unreadCount} onClick={() => void run(async () => { await feed?.markRead() })}>全部已读</Button>
      </div>
      {(error || feed?.error) && <p role="alert">{error || feed?.error}</p>}
      <ul className="jx-message-list">
        {items.map(item => <li key={item.id} data-unread={!item.isRead}><button type="button" disabled={busy} onClick={() => {
          if (!item.isRead) void run(async () => { await feed?.markRead(item.id) })
          openItem(item)
        }}>
          <strong>{item.title}</strong>
          <Badge tone={item.category === 'approval' ? 'amber' : 'blue'}>{notificationCategories[item.category]}</Badge>
          <p>{item.body}</p><small>{formatDate(item.createdAt)}</small>
        </button></li>)}
      </ul>
      {!items.length && <p className="jx-empty">暂无匹配的消息</p>}
    </div>
  </Drawer>
}

export function notificationRoute(item: ConsoleNotification, routes: readonly string[]): ConsoleRoute | undefined {
  if (item.linkRoute === 'invitations' && item.category === 'approval' && routes.includes('join-approvals')) return 'join-approvals'
  if (item.linkRoute && routes.includes(item.linkRoute)) return item.linkRoute as ConsoleRoute
  return undefined
}

export function NotificationToast({ openItem }: { openItem(item: ConsoleNotification): void }) {
  const feed = useNotifications()
  if (!feed?.toast) return null
  const item = feed.toast
  return <div className="jx-push-toast">
    <BellRing size={19} aria-hidden />
    <div role="status"><strong>{item.title}</strong><p>{item.body}</p>
      {item.linkRoute && <Button size="sm" variant="ghost" onClick={() => { openItem(item); feed.closeToast() }}>查看消息</Button>}
    </div>
    <Button size="sm" variant="ghost" aria-label="关闭推送提示" icon={<X size={16} />} onClick={feed.closeToast} />
  </div>
}
