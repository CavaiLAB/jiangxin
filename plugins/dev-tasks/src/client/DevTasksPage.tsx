/**
 * 「开发任务」整页：标题与操作（仓库、刷新、新建）、搜索与三个筛选、五列看板；点卡片开详情抽屉。
 *
 * 版式照匠心自己的插件页（浅灰页面底加白卡片，见 docs/16-design.md 第 3.1 节），颜色、圆角只用 --dsw-* 变量。
 * 控件优先用 DSH 原语（按钮、输入框、标签），下拉用 @jx/ui-kit 的 Select，抽屉用 @jx/ui-kit 的 Drawer。
 * 组件拿不到插件上下文：调接口、开会话、打开文件的函数都是注册时经 inject 交进来的（见 index.tsx）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Button, IconPlusOutlineRegular, IconRefreshOutlineRegular, IconSearchOutlineRegular, Input, Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription, NoticeTitle, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner } from '@jx/ui-kit'
import { PRIORITIES, dialectByName, lookup } from '../core/dialect.ts'
import type { RepoInfo, TaskList, TaskSummary } from '../core/model.ts'
import { MEMORY, PRIORITY_TONE, SURFACE, type DevTasksPageProps, type Translate } from './common.ts'
import { UNCLAIMED, buildBoard, filterOptions, hasFilters, type BoardFilters } from './board.ts'
import { NewTaskDialog } from './NewTaskDialog.tsx'
import { TaskDrawer } from './TaskDrawer.tsx'
import css from './DevTasksPage.module.css'

/** 下拉里「全部」那一项的值（Base UI 的下拉要每一项都有值）。 */
const ALL = '__all__'

type Load<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; value: T }

/**
 * 画「开发任务」页。
 * @param props 翻译函数和注册时注入的东西。
 */
export function DevTasksPage(props: DevTasksPageProps): ReactNode {
  const { t, api, doneLimit, memory } = props
  const [repos, setRepos] = useState<Load<{ repos: RepoInfo[]; defaultActor: string }>>({ state: 'loading' })
  const [repoKey, setRepoKey] = useState<string | undefined>(undefined)
  const [list, setList] = useState<Load<TaskList> | undefined>(undefined)
  const [filters, setFilters] = useState<BoardFilters>({ query: '' })
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [creating, setCreating] = useState(false)
  const [showProblems, setShowProblems] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [actor, setActorState] = useState<string>(() => memory.get(MEMORY.actor) ?? '')
  const latest = useRef(0)

  // 读仓库列表（刷新时也重读：工作区可能刚加上）。
  useEffect(() => {
    const abort = new AbortController()
    void api.repos(abort.signal).then((result) => {
      if (abort.signal.aborted) return
      if (!result.ok) {
        setRepos({ state: 'error', message: result.message })
        return
      }
      // DSH 自己建的默认工作区，标题是固定的 default-workspace，照 DSH 的做法按界面语言显示成「默认工作区」。
      const repos = result.value.repos.map(repo => (repo.title === 'default-workspace' ? { ...repo, title: t('repo.default') } : repo))
      setRepos({ state: 'ready', value: { ...result.value, repos } })
      setRepoKey((current) => {
        const usable = repos
        if (current !== undefined && usable.some(repo => repo.key === current)) return current
        const remembered = memory.get(MEMORY.repo)
        if (remembered !== undefined && usable.some(repo => repo.key === remembered)) return remembered
        return (usable.find(repo => repo.hasTasks) ?? usable[0])?.key
      })
    })
    return () => { abort.abort() }
  }, [api, memory, reloadToken, t])

  const repoInfo = repos.state === 'ready' ? repos.value.repos.find(repo => repo.key === repoKey) : undefined

  // 读任务列表。只认最后一次请求的结果。
  useEffect(() => {
    if (repoInfo === undefined || !repoInfo.hasTasks) {
      setList(undefined)
      return
    }
    const request = ++latest.current
    const abort = new AbortController()
    setList(previous => previous?.state === 'ready' && previous.value.repo.key === repoInfo.key ? previous : { state: 'loading' })
    void api.list(repoInfo.key, abort.signal).then((result) => {
      if (request !== latest.current || abort.signal.aborted) return
      setList(result.ok ? { state: 'ready', value: result.value } : { state: 'error', message: result.message })
    })
    return () => { abort.abort() }
  }, [api, repoInfo?.key, repoInfo?.hasTasks, reloadToken])

  const reload = useCallback(() => { setReloadToken(token => token + 1) }, [])

  const chooseRepo = useCallback((key: string) => {
    setRepoKey(key)
    setSelected(undefined)
    setFilters({ query: '' })
    memory.set(MEMORY.repo, key)
  }, [memory])

  const setActor = useCallback((value: string) => {
    setActorState(value)
    memory.set(MEMORY.actor, value)
  }, [memory])

  const effectiveActor = actor !== '' ? actor : repos.state === 'ready' ? repos.value.defaultActor : ''

  const tasks: TaskSummary[] = list?.state === 'ready' ? list.value.tasks : []
  const board = useMemo(() => buildBoard(tasks, filters, doneLimit), [tasks, filters, doneLimit])
  const options = useMemo(() => filterOptions(tasks), [tasks])
  const dialect = repoInfo?.dialect === undefined ? undefined : dialectByName(repoInfo.dialect)

  // 抽屉里改完一个任务：把卡片上的字段换成新的，不整页重读。
  const onTaskChanged = useCallback((task: TaskSummary) => {
    setList((previous) => {
      if (previous?.state !== 'ready') return previous
      const exists = previous.value.tasks.some(item => item.id === task.id)
      const next = exists ? previous.value.tasks.map(item => (item.id === task.id ? task : item)) : [...previous.value.tasks, task]
      return { state: 'ready', value: { ...previous.value, tasks: next } }
    })
  }, [])

  const allLabel = t('filter.all')
  const areaLabel = (code: string): string => {
    const name = lookup(dialect?.areas, code)
    return name === undefined || name === code ? code : `${code} ${name}`
  }

  let body: ReactNode
  if (repos.state === 'loading') body = <Loading label={t('loading.repos')} />
  else if (repos.state === 'error') body = <LoadError t={t} message={repos.message} onRetry={reload} />
  else if (repos.value.repos.length === 0) body = <Empty title={t('empty.repos.title')} body={t('empty.repos.body')} />
  else if (repoInfo !== undefined && !repoInfo.hasTasks) body = <Empty title={t('empty.noTasksDir.title')} body={t('empty.noTasksDir.body')} />
  else if (list === undefined || list.state === 'loading') body = <Loading label={t('loading')} />
  else if (list.state === 'error') body = <LoadError t={t} message={list.message} onRetry={reload} />
  else if (list.value.tasks.length === 0) {
    body = <Empty title={t('empty.noTasks.title')} body={t('empty.noTasks.body')} />
  } else {
    body = (
      <div className={css.board} data-jx-board>
        {board.columns.map(column => (
          <section key={column.status} className={css.column} aria-label={t(`status.${column.status}`)} data-status={column.status}>
            <h2 className={css.columnHead}>
              <span className={css.dot} data-status={column.status} aria-hidden="true" />
              <span className={css.columnName}>{t(`status.${column.status}`)}</span>
              <span className={css.columnCount}>{column.total}</span>
            </h2>
            <ul className={css.cards}>
              {column.cards.map(task => (
                <li key={task.id}>
                  <TaskCard t={t} task={task} selected={task.id === selected} onOpen={() => { setSelected(task.id) }} />
                </li>
              ))}
            </ul>
            {column.cards.length === 0 ? <p className={css.columnEmpty}>{t('column.empty')}</p> : null}
            {column.total > column.cards.length ? <p className={css.columnMore}>{t('column.more', { count: column.total - column.cards.length })}</p> : null}
          </section>
        ))}
      </div>
    )
  }

  const ready = list?.state === 'ready' ? list.value : undefined
  const canCreate = repoInfo?.hasTasks === true && repoInfo.canCreate === true

  return (
    <div className={`${css.page} ${SURFACE}`} data-jx-dev-tasks>
      <div className={css.card}>
        <header className={css.heading}>
          <div className={css.headingText}>
            <h1>{t('title')}</h1>
            <p>{t('description')}</p>
          </div>
          <div className={css.actions}>
            {repos.state === 'ready' && repos.value.repos.length > 0 ? (
              <Select
                items={repos.value.repos.map(repo => ({ value: repo.key, label: repo.hasTasks ? repo.title : t('repo.noTasks', { title: repo.title }) }))}
                value={repoKey ?? null}
                onValueChange={(next) => { if (typeof next === 'string') chooseRepo(next) }}
              >
                <SelectTrigger aria-label={t('repo.label')} className="jx:min-w-36 jx:max-w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {repos.value.repos.map(repo => (
                    <SelectItem key={repo.key} value={repo.key}>{repo.hasTasks ? repo.title : t('repo.noTasks', { title: repo.title })}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button variant="outline" size="sm" icon={<IconRefreshOutlineRegular size={16} />} onClick={reload}>{t('refresh')}</Button>
            <Button variant="primary" size="sm" icon={<IconPlusOutlineRegular size={16} />} disabled={!canCreate} onClick={() => { setCreating(true) }}>
              {t('create')}
            </Button>
          </div>
        </header>

        {ready === undefined ? null : (
          <div className={css.toolbar} role="search">
            <Input
              className={css.search}
              icon={<IconSearchOutlineRegular size={16} />}
              aria-label={t('search.label')}
              placeholder={t('search.placeholder')}
              value={filters.query}
              onChange={(event) => { setFilters(previous => ({ ...previous, query: event.target.value })) }}
            />
            <FilterSelect
              label={t('filter.area.label')}
              display={value => t('filter.area', { value })}
              allLabel={allLabel}
              value={filters.area}
              items={options.areas.map(code => ({ value: code, label: areaLabel(code) }))}
              onChange={(area) => { setFilters(previous => ({ ...previous, area })) }}
            />
            <FilterSelect
              label={t('filter.priority.label')}
              display={value => t('filter.priority', { value })}
              allLabel={allLabel}
              value={filters.priority}
              items={PRIORITIES.map(p => ({ value: p, label: p }))}
              onChange={(priority) => { setFilters(previous => ({ ...previous, priority })) }}
            />
            <FilterSelect
              label={t('filter.owner.label')}
              display={value => t('filter.owner', { value })}
              allLabel={allLabel}
              value={filters.owner}
              items={[{ value: UNCLAIMED, label: t('filter.unclaimed') }, ...options.owners.map(owner => ({ value: owner, label: owner }))]}
              onChange={(owner) => { setFilters(previous => ({ ...previous, owner })) }}
            />
            {hasFilters(filters) ? <Button variant="ghost" size="sm" onClick={() => { setFilters({ query: '' }) }}>{t('filter.clear')}</Button> : null}
            <span className={css.spacer} />
            <span className={css.summary} role="status">
              {hasFilters(filters)
                ? t('summary.filtered', { shown: board.shown, total: ready.tasks.length, limit: doneLimit })
                : t('summary', { total: ready.tasks.length, limit: doneLimit })}
            </span>
          </div>
        )}

        {ready !== undefined && ready.problems.length > 0 ? (
          <div className={css.problems}>
            <Notice tone="warning" role="status">
              <NoticeTitle>{t('problems', { count: ready.problems.length })}</NoticeTitle>
              <NoticeDescription>
                <button type="button" className={css.linkButton} aria-expanded={showProblems} onClick={() => { setShowProblems(v => !v) }}>
                  {t('problems.show')}
                </button>
                {showProblems ? (
                  <ul className={css.problemList}>
                    {ready.problems.map(problem => <li key={`${problem.file}:${problem.message}`}><code>{problem.file}</code> {problem.message}</li>)}
                  </ul>
                ) : null}
              </NoticeDescription>
            </Notice>
          </div>
        ) : null}

        <div className={css.bodyArea}>{body}</div>
      </div>

      {repoInfo !== undefined && ready !== undefined ? (
        <TaskDrawer
          {...props}
          repo={repoInfo}
          taskId={selected}
          actor={effectiveActor}
          onActorChange={setActor}
          onClose={() => { setSelected(undefined) }}
          onChanged={onTaskChanged}
        />
      ) : null}
      {repoInfo !== undefined && dialect !== undefined && creating ? (
        <NewTaskDialog
          t={t}
          api={api}
          repo={repoInfo}
          dialect={dialect}
          tasks={tasks}
          actor={effectiveActor}
          onActorChange={setActor}
          onClose={() => { setCreating(false) }}
          onCreated={(task) => {
            setCreating(false)
            onTaskChanged(task)
            setSelected(task.id)
          }}
        />
      ) : null}
    </div>
  )
}

/** 一张卡片：编号、优先级、标题、认领人、估时。整张是一个按钮。 */
function TaskCard({ t, task, selected, onOpen }: { t: Translate; task: TaskSummary; selected: boolean; onOpen: () => void }): ReactNode {
  const owner = task.owner === '' ? t('card.unclaimed') : task.owner
  return (
    <button
      type="button"
      className={css.taskCard}
      data-selected={selected || undefined}
      aria-haspopup="dialog"
      aria-label={t('card.label', { id: task.id, title: task.title, priority: task.priority, owner })}
      onClick={onOpen}
    >
      <span className={css.cardTop}>
        <span className={css.cardId}>{task.id}</span>
        <Tag tone={lookup(PRIORITY_TONE, task.priority) ?? 'outline'} className={css.priorityTag}>{task.priority}</Tag>
      </span>
      <span className={css.cardTitle}>{task.title}</span>
      <span className={css.cardMeta}>
        <span className={task.owner === '' ? css.muted : undefined}>{owner}</span>
        <span className={css.spacer} />
        {task.acceptance.total > 0 ? <span>{task.acceptance.done}/{task.acceptance.total}</span> : null}
        <span>{task.estimate}</span>
      </span>
    </button>
  )
}

/** 筛选用的下拉：按钮上写「领域：全部」，第一项是「全部」。 */
function FilterSelect({ label, display, allLabel, value, items, onChange }: {
  label: string
  display: (value: string) => string
  allLabel: string
  value: string | undefined
  items: { value: string; label: string }[]
  onChange: (value: string | undefined) => void
}): ReactNode {
  const all = [{ value: ALL, label: allLabel }, ...items]
  const current = all.find(item => item.value === (value ?? ALL))
  return (
    <Select
      items={all.map(item => ({ value: item.value, label: display(item.label) }))}
      value={value ?? ALL}
      onValueChange={(next) => { onChange(next === ALL || next === null ? undefined : next) }}
    >
      <SelectTrigger aria-label={label} className="jx:w-auto jx:min-w-28">
        <SelectValue>{display(current?.label ?? allLabel)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {all.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

function Loading({ label }: { label: string }): ReactNode {
  return (
    <div className={css.state} role="status">
      <Spinner />
      <span>{label}</span>
    </div>
  )
}

function LoadError({ t, message, onRetry }: { t: Translate; message: string; onRetry: () => void }): ReactNode {
  return (
    <div className={css.state}>
      <Notice tone="danger" className={css.stateNotice}>
        <NoticeTitle>{t('error.title')}</NoticeTitle>
        <NoticeDescription>{message}</NoticeDescription>
      </Notice>
      <Button variant="outline" size="sm" onClick={onRetry}>{t('error.retry')}</Button>
    </div>
  )
}

function Empty({ title, body }: { title: string; body: string }): ReactNode {
  return (
    <div className={css.state}>
      <p className={css.emptyTitle}>{title}</p>
      <p className={css.emptyBody}>{body}</p>
    </div>
  )
}
