/**
 * 任务详情抽屉：状态下拉、标签、字段、背景、验收（可勾）、进度日志，底部是「交给 Agent」「认领」「写一条进度」「打开任务文件」。
 *
 * 每次改动都带着读到的版本（revision）；任务文件在别处（命令行、编码代理）被改过时宿主回 409，这里重读一次再请人重试。
 * 写入要署名：没有署名时先弹一个小框请人填，填过的记在这台浏览器里。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Button, Checkbox, IconCopyOutlineRegular, IconFolderOpenOutlineRegular, IconSendOutlineRegular, Input, Modal, Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Drawer, Field, FieldDescription, FieldGroup, FieldLabel, PortalContainerProvider,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner,
} from '@jx/ui-kit'
import { STATUSES, dialectByName, lookup } from '../core/dialect.ts'
import { agentPrompt, toSummaryFromDetail, type RepoInfo, type TaskDetail, type TaskSummary } from '../core/model.ts'
import type { ChangeAction } from '../shared/protocol.ts'
import { isStatus } from './board.ts'
import { PRIORITY_TONE, SURFACE, type DevTasksPageProps, type Translate } from './common.ts'
import css from './DevTasksPage.module.css'

/** 抽屉的属性。 */
export type TaskDrawerProps = DevTasksPageProps & {
  repo: RepoInfo
  /** 打开哪个任务；undefined 是关着。 */
  taskId: string | undefined
  /** 当前署名（记住的或宿主给的缺省）；空串表示还没有。 */
  actor: string
  onActorChange: (actor: string) => void
  onClose: () => void
  /** 改完以后把新的卡片字段交回看板。 */
  onChanged: (task: TaskSummary) => void
}

type Loaded = { task: TaskDetail; path: string }

/** 等署名的那一步：填完以后要接着做的事。 */
type Pending = { then: (actor: string) => void } | undefined

/**
 * 画详情抽屉。
 * @param props 见 TaskDrawerProps。
 */
export function TaskDrawer(props: TaskDrawerProps): ReactNode {
  const { t, api, repo, taskId, actor, onActorChange, onClose, onChanged, handToAgent, openFile, copyText } = props
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [logOpen, setLogOpen] = useState(false)
  const [askActor, setAskActor] = useState<Pending>(undefined)
  const request = useRef(0)

  const load = useCallback(async (id: string) => {
    const mine = ++request.current
    const result = await api.task(repo.key, id)
    if (mine !== request.current) return
    if (result.ok) {
      setLoaded(result.value)
      setError(undefined)
      onChanged(toSummaryFromDetail(result.value.task))
    } else {
      setError(result.message)
    }
  }, [api, repo.key, onChanged])

  useEffect(() => {
    request.current += 1
    setLoaded(undefined)
    setError(undefined)
    setNotice(undefined)
    setBusy(false)
    if (taskId !== undefined) void load(taskId)
  }, [taskId, load])

  /** 要署名才能做的事：有合法署名直接做，没有先问。 */
  const withActor = (then: (who: string) => void): void => {
    if (!actorProblem(actor)) then(actor.trim())
    else setAskActor({ then })
  }

  const apply = (change: ChangeAction, actorOverride?: string): void => {
    if (loaded === undefined) return
    const target = loaded.task
    const run = (who: string): void => {
      const mine = ++request.current
      setBusy(true)
      setNotice(t('detail.saving'))
      void api.change(repo.key, target.id, who, target.revision, change).then(async (result) => {
        if (mine !== request.current) return
        setBusy(false)
        if (result.ok) {
          setLoaded(result.value)
          onChanged(toSummaryFromDetail(result.value.task))
          setNotice(t('detail.saved'))
          return
        }
        setNotice(result.message)
        // 别处改过：重读，页面上换成最新的内容。
        if (result.code === 'conflict') await load(target.id)
      })
    }
    if (actorOverride !== undefined && !actorProblem(actorOverride)) run(actorOverride.trim())
    else withActor(run)
  }

  const handOff = (): void => {
    if (loaded === undefined) return
    const fullPath = repo.isWorkspace === false ? loaded.path : undefined
    const outcome = handToAgent(repo, agentPrompt(loaded.task, repo.title, t('lang') === 'en' ? 'en' : 'zh', undefined, fullPath))
    setNotice(outcome === 'workspace' ? t('notice.agentStarted') : outcome === 'default' ? t('notice.agentDefault') : t('notice.agentUnavailable'))
  }

  const copyPath = async (): Promise<void> => {
    if (loaded === undefined) return
    setNotice(await copyText(loaded.path) ? t('notice.copied') : t('notice.copyFailed', { path: loaded.path }))
  }

  const open = async (): Promise<void> => {
    if (loaded === undefined) return
    const outcome = await openFile(loaded.path)
    if (outcome === 'opened') {
      setNotice(t('notice.opened'))
      return
    }
    const copied = await copyText(loaded.path)
    setNotice(copied ? t('notice.openFallback', { path: loaded.path }) : t('notice.copyFailed', { path: loaded.path }))
  }

  const task = loaded?.task
  const dialect = repo.dialect === undefined ? undefined : dialectByName(repo.dialect)
  const areaName = task === undefined ? '' : lookup(dialect?.areas, task.area) ?? task.area
  const stageName = task === undefined ? undefined : lookup(dialect?.stages, task.stage)
  const waveName = task === undefined || typeof task.wave !== 'number' ? undefined : lookup(dialect?.waves, task.wave)
  const statusItems = STATUSES.map(status => ({ value: status, label: t(`status.${status}`) }))
  const claimed = task !== undefined && task.owner !== '' && task.owner === actor

  return (
    <>
      <Drawer
        open={taskId !== undefined}
        onClose={onClose}
        title={taskId ?? ''}
        closeLabel={t('detail.close')}
        width={540}
        className={SURFACE}
        footer={task === undefined ? undefined : (
          <div className={css.drawerFooter}>
            <div className={css.drawerActions}>
              <Button variant="primary" size="sm" icon={<IconSendOutlineRegular size={16} />} onClick={handOff}>{t('detail.agent')}</Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => { apply({ kind: 'claim', ...(claimed ? { owner: '' } : {}) }) }}>
                {claimed ? t('detail.unclaim') : t('detail.claim')}
              </Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => { withActor(() => { setLogOpen(true) }) }}>{t('detail.writeLog')}</Button>
              <span className={css.spacer} />
              <Button variant="outline" size="sm" icon={<IconFolderOpenOutlineRegular size={16} />} onClick={() => { void open() }}>{t('detail.openFile')}</Button>
            </div>
            <p className={css.drawerHint}>{t('detail.agentHint')}</p>
            <p className={css.drawerNotice} role="status" aria-live="polite">{notice ?? ''}</p>
          </div>
        )}
      >
        {task === undefined ? (
          error === undefined ? (
            <div className={css.state} role="status"><Spinner /><span>{t('detail.loading')}</span></div>
          ) : (
            <p className={css.drawerError} role="alert">{error}</p>
          )
        ) : (
          <div className={css.detail} data-jx-task-detail>
            <div className={css.detailPath}>
              <code>{task.file}</code>
              <button type="button" className={css.iconButton} aria-label={t('detail.copyPath')} title={t('detail.copyPath')} onClick={() => { void copyPath() }}>
                <IconCopyOutlineRegular size={16} />
              </button>
            </div>
            <h3 className={css.detailTitle}>{task.title}</h3>
            <div className={css.detailTags}>
              <Select
                items={statusItems}
                value={isStatus(task.status) ? task.status : null}
                onValueChange={(next) => { if (typeof next === 'string' && next !== task.status) apply({ kind: 'status', status: next }) }}
                disabled={busy}
              >
                <SelectTrigger aria-label={t('detail.status')} className="jx:w-auto jx:min-w-28" size="sm">
                  <span className={css.dot} data-status={task.status} aria-hidden="true" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusItems.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Tag tone={lookup(PRIORITY_TONE, task.priority) ?? 'outline'}>{task.priority}</Tag>
              <Tag tone="neutral">{areaName}</Tag>
              <Tag tone="neutral">{task.type}</Tag>
            </div>
            <dl className={css.kv}>
              <dt>{t('detail.owner')}</dt><dd>{task.owner === '' ? t('card.unclaimed') : task.owner}</dd>
              <dt>{t('detail.estimate')}</dt><dd>{task.estimate}</dd>
              <dt>{t('detail.stage')}</dt><dd>{stageName === undefined || stageName === task.stage ? task.stage : `${task.stage} ${stageName}`}</dd>
              <dt>{t('detail.wave')}</dt><dd>{waveName === undefined || waveName === String(task.wave) ? String(task.wave) : `${task.wave} ${waveName}`}</dd>
              <dt>{t('detail.depends')}</dt><dd className={css.mono}>{task.depends.length === 0 ? t('detail.none') : task.depends.join('、')}</dd>
              <dt>{t('detail.refs')}</dt>
              <dd>{task.refs.length === 0 ? t('detail.none') : <ul className={css.refList}>{task.refs.map(ref => <li key={ref} className={css.mono}>{ref}</li>)}</ul>}</dd>
              <dt>{t('detail.updated')}</dt><dd>{task.updated}</dd>
            </dl>
            <section aria-labelledby="jx-dev-tasks-bg">
              <h4 id="jx-dev-tasks-bg" className={css.sectionTitle}>{t('detail.background')}</h4>
              <p className={css.prose}>{inlineCode(task.background)}</p>
            </section>
            <section aria-labelledby="jx-dev-tasks-acc">
              <h4 id="jx-dev-tasks-acc" className={css.sectionTitle}>
                {t('detail.acceptance')} <span className={css.muted}>{t('detail.acceptance.count', { done: task.acceptance.done, total: task.acceptance.total })}</span>
              </h4>
              {task.acceptanceItems.length === 0 ? <p className={css.muted}>{t('detail.acceptance.empty')}</p> : (
                <ul className={css.checklist}>
                  {task.acceptanceItems.map(item => (
                    <li key={item.index} style={{ paddingInlineStart: item.depth * 20 }}>
                      <Checkbox
                        checked={item.checked}
                        label={item.text}
                        disabled={busy}
                        onChange={(next) => { apply({ kind: 'acceptance', index: item.index, checked: next }) }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="jx-dev-tasks-log">
              <h4 id="jx-dev-tasks-log" className={css.sectionTitle}>{t('detail.log')}</h4>
              {task.log.length === 0 ? <p className={css.muted}>{t('detail.log.empty')}</p> : (
                <ol className={css.log}>
                  {task.log.map((entry, index) => (
                    <li key={index}>
                      {entry.date === '' ? null : <span className={css.logDate}>{entry.date}</span>}
                      <span>{entry.actor === '' ? entry.note : `${entry.actor}：${entry.note}`}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            {task.otherSections.map(section => (
              <section key={section.title}>
                <h4 className={css.sectionTitle}>{section.title}</h4>
                <p className={css.prose}>{inlineCode(section.text)}</p>
              </section>
            ))}
          </div>
        )}
      </Drawer>
      <LogDialog
        t={t}
        open={logOpen}
        actor={actor}
        onActorChange={onActorChange}
        onClose={() => { setLogOpen(false) }}
        onSubmit={(note, who) => {
          setLogOpen(false)
          apply({ kind: 'log', note }, who)
        }}
      />
      <ActorDialog
        t={t}
        open={askActor !== undefined}
        onClose={() => { setAskActor(undefined) }}
        onSubmit={(who) => {
          const pending = askActor
          setAskActor(undefined)
          onActorChange(who)
          pending?.then(who)
        }}
      />
    </>
  )
}

/**
 * 一段文字里的 `代码` 画成 code，其余原样（不解析别的 Markdown）。
 * @param text 任务文件里的一段原文。
 */
function inlineCode(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`)/).map((part, index) => (
    part.length > 2 && part.startsWith('`') && part.endsWith('`') ? <code key={index}>{part.slice(1, -1)}</code> : part
  ))
}

/** 控制字符与看不见的格式字符，和 core/taskfile.ts 的 checkActor 保持一致。 */
const ACTOR_BAD_CHAR = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufffe\uffff]/

/** 署名合不合 pm.py 的规矩：不空、不是 someone、没有空白和全角冒号、没有引号或控制/不可见字符。 */
export function actorProblem(value: string): boolean {
  const v = value.trim()
  return v === '' || v === 'someone' || /\s/.test(v) || v.includes('：') || /["\\]/.test(v) || ACTOR_BAD_CHAR.test(v) || v.length > 64
}

/** 署名输入框：标签、说明、校验。 */
export function ActorField({ t, id, value, onChange, invalid }: { t: Translate; id: string; value: string; onChange: (v: string) => void; invalid: boolean }): ReactNode {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t('actor.label')}</FieldLabel>
      <Input id={id} value={value} placeholder={t('actor.placeholder')} aria-invalid={invalid || undefined}
        aria-describedby={`${id}-hint`} onChange={(event) => { onChange(event.target.value) }} />
      <FieldDescription id={`${id}-hint`}>{t('actor.hint')}</FieldDescription>
    </Field>
  )
}

/** 写一条进度：一行字，外加署名。 */
function LogDialog({ t, open, actor, onActorChange, onClose, onSubmit }: {
  t: Translate; open: boolean; actor: string; onActorChange: (actor: string) => void; onClose: () => void; onSubmit: (note: string, who: string) => void
}): ReactNode {
  const [note, setNote] = useState('')
  const [who, setWho] = useState(actor)
  useEffect(() => {
    if (open) {
      setNote('')
      setWho(actor)
    }
  }, [open, actor])
  const invalid = note.trim() === '' || actorProblem(who)
  const submit = (): void => {
    if (invalid) return
    const nextActor = who.trim()
    if (nextActor !== actor) onActorChange(nextActor)
    onSubmit(note.trim(), nextActor)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('log.title')}
      closeLabel={t('detail.close')}
      className={SURFACE}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button variant="primary" disabled={invalid} onClick={submit}>{t('log.submit')}</Button>
        </>
      )}
    >
      <PortalContainerProvider>
        <form onSubmit={(event) => { event.preventDefault(); submit() }}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="jx-dev-tasks-log-note">{t('log.note')}</FieldLabel>
              <Input id="jx-dev-tasks-log-note" data-modal-autofocus value={note} maxLength={500} placeholder={t('log.placeholder')}
                onChange={(event) => { setNote(event.target.value.replace(/[\r\n]+/g, ' ')) }} />
            </Field>
            <ActorField t={t} id="jx-dev-tasks-log-actor" value={who} onChange={setWho} invalid={who !== '' && actorProblem(who)} />
          </FieldGroup>
        </form>
      </PortalContainerProvider>
    </Modal>
  )
}

/** 第一次写入前请人填署名。 */
function ActorDialog({ t, open, onClose, onSubmit }: { t: Translate; open: boolean; onClose: () => void; onSubmit: (actor: string) => void }): ReactNode {
  const [who, setWho] = useState('')
  useEffect(() => { if (open) setWho('') }, [open])
  const invalid = actorProblem(who)
  const submit = (): void => { if (!invalid) onSubmit(who.trim()) }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('actor.ask.title')}
      closeLabel={t('detail.close')}
      className={SURFACE}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button variant="primary" disabled={invalid} onClick={submit}>{t('actor.ask.submit')}</Button>
        </>
      )}
    >
      <form onSubmit={(event) => { event.preventDefault(); submit() }}>
        <ActorField t={t} id="jx-dev-tasks-ask-actor" value={who} onChange={setWho} invalid={who !== '' && invalid} />
      </form>
    </Modal>
  )
}
