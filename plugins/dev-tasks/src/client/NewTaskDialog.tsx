/**
 * 新建任务的弹窗：字段和 pm.py add 的参数对应，另外能直接写背景和验收条目。取值的选项来自仓库的方言
 * （领域、阶段、工作线、类型）。校验以宿主为准，宿主回的短句显示在弹窗里。
 */
import { useId, useState, type ReactNode } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Field, FieldDescription, FieldError, FieldGroup, FieldLabel, PortalContainerProvider,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit'
import { PRIORITIES, type Dialect } from '../core/dialect.ts'
import { toSummaryFromDetail, type RepoInfo, type TaskSummary } from '../core/model.ts'
import type { NewTask } from '../core/taskfile.ts'
import type { TasksApi } from './api.ts'
import { splitAcceptance, splitList } from './board.ts'
import { SURFACE, type Translate } from './common.ts'
import { ActorField, actorProblem } from './TaskDrawer.tsx'
import css from './DevTasksPage.module.css'

/** 弹窗的属性。 */
export interface NewTaskDialogProps {
  t: Translate
  api: TasksApi
  repo: RepoInfo
  dialect: Dialect
  /** 仓库里已有的任务，给领域缺省值用。 */
  tasks: readonly TaskSummary[]
  actor: string
  onActorChange: (actor: string) => void
  onClose: () => void
  onCreated: (task: TaskSummary) => void
}

/** 一个下拉字段。 */
function SelectField({ id, label, value, items, onChange, placeholder, error }: {
  id: string; label: string; value: string | null; items: { value: string; label: string }[]; onChange: (value: string) => void
  placeholder?: string; error?: string
}): ReactNode {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={items} value={value} onValueChange={(next) => { if (typeof next === 'string') onChange(next) }}>
        <SelectTrigger id={id} aria-label={label} className="jx:w-full" aria-required={placeholder ? true : undefined}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {error && <FieldError id={`${id}-err`}>{error}</FieldError>}
    </Field>
  )
}

/**
 * 画新建任务的弹窗（开着时才挂上）。
 * @param props 见 NewTaskDialogProps。
 */
export function NewTaskDialog({ t, api, repo, dialect, tasks, actor, onActorChange, onClose, onCreated }: NewTaskDialogProps): ReactNode {
  const id = useId()
  const stages = Object.keys(dialect.stages)
  const areas = Object.keys(dialect.areas)
  const waves = Object.keys(dialect.waves)
  const [title, setTitle] = useState('')
  const [area, setArea] = useState(() => {
    // 缺省取仓库里任务最多的那个领域。
    const counts = new Map<string, number>()
    for (const task of tasks) {
      if (Object.hasOwn(dialect.areas, task.area)) counts.set(task.area, (counts.get(task.area) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? areas[0] ?? ''
  })
  const [stage, setStage] = useState(stages.includes('MX') ? 'MX' : stages[0] ?? '')
  const [wave, setWave] = useState<string | null>(dialect.defaultWave === undefined ? null : String(dialect.defaultWave))
  const [priority, setPriority] = useState('P1')
  const [type, setType] = useState(dialect.types.includes('feature') ? 'feature' : dialect.types[0] ?? '')
  const [estimate, setEstimate] = useState('1d')
  const [depends, setDepends] = useState('')
  const [refs, setRefs] = useState('')
  const [background, setBackground] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [who, setWho] = useState(actor)
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)

  const titleMissing = title.trim() === ''
  const invalid = titleMissing || wave === null || actorProblem(who)

  const submit = (): void => {
    setTouched(true)
    if (invalid || busy) return
    const input: NewTask = {
      title: title.trim(), stage, area, wave: Number(wave), priority, type, estimate: estimate.trim(),
      depends: splitList(depends), refs: splitList(refs),
      ...(background.trim() === '' ? {} : { background }),
      ...(splitAcceptance(acceptance).length === 0 ? {} : { acceptance: splitAcceptance(acceptance) }),
    }
    setBusy(true)
    setError(undefined)
    if (who.trim() !== actor) onActorChange(who.trim())
    void api.create(repo.key, who.trim(), input).then((result) => {
      setBusy(false)
      if (result.ok) onCreated(toSummaryFromDetail(result.value.task))
      else setError(result.message)
    })
  }

  const areaItems = areas.map(code => ({ value: code, label: dialect.areas[code] === code ? code : `${code} ${dialect.areas[code] ?? ''}` }))
  const stageItems = stages.map(code => ({ value: code, label: dialect.stages[code] === code ? code : `${code} ${dialect.stages[code] ?? ''}` }))
  const waveItems = waves.map(code => ({ value: code, label: dialect.waves[Number(code)] === code ? code : `${code} ${dialect.waves[Number(code)] ?? ''}` }))

  return (
    <Modal
      open
      onClose={onClose}
      title={t('new.title')}
      closeLabel={t('detail.close')}
      className={`${SURFACE} ${css.newDialog}`}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button variant="primary" disabled={busy || (touched && invalid)} onClick={submit}>{t('new.submit')}</Button>
        </>
      )}
    >
      <PortalContainerProvider>
        <form className={css.newForm} onSubmit={(event) => { event.preventDefault(); submit() }}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-title`}>{t('new.titleField')}</FieldLabel>
              <Input id={`${id}-title`} data-modal-autofocus value={title} maxLength={120} placeholder={t('new.titlePlaceholder')}
                aria-invalid={(touched && titleMissing) || undefined} aria-describedby={touched && titleMissing ? `${id}-title-err` : undefined}
                onChange={(event) => { setTitle(event.target.value.replace(/[\r\n]+/g, ' ')) }} />
              {touched && titleMissing ? <FieldError id={`${id}-title-err`}>{t('required')}</FieldError> : null}
            </Field>
            <div className={css.formGrid}>
              <SelectField id={`${id}-area`} label={t('new.area')} value={area} items={areaItems} onChange={setArea} />
              <SelectField id={`${id}-stage`} label={t('new.stage')} value={stage} items={stageItems} onChange={setStage} />
              <SelectField id={`${id}-wave`} label={t('new.wave')} value={wave} items={waveItems} onChange={setWave}
                placeholder={dialect.defaultWave === undefined ? t('new.chooseWave') : undefined}
                error={touched && wave === null ? t('new.chooseWave') : undefined} />
              <SelectField id={`${id}-priority`} label={t('new.priority')} value={priority} items={PRIORITIES.map(p => ({ value: p, label: p }))} onChange={setPriority} />
              <SelectField id={`${id}-type`} label={t('new.type')} value={type} items={dialect.types.map(item => ({ value: item, label: item }))} onChange={setType} />
              <Field>
                <FieldLabel htmlFor={`${id}-estimate`}>{t('new.estimate')}</FieldLabel>
                <Input id={`${id}-estimate`} value={estimate} aria-describedby={`${id}-estimate-hint`} onChange={(event) => { setEstimate(event.target.value) }} />
                <FieldDescription id={`${id}-estimate-hint`}>{t('new.estimateHint')}</FieldDescription>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={`${id}-bg`}>{t('new.background')}</FieldLabel>
              <Textarea id={`${id}-bg`} value={background} rows={3} placeholder={t('new.backgroundPlaceholder')} onChange={(event) => { setBackground(event.target.value) }} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-acc`}>{t('new.acceptance')}</FieldLabel>
              <Textarea id={`${id}-acc`} value={acceptance} rows={3} placeholder={t('new.acceptancePlaceholder')} onChange={(event) => { setAcceptance(event.target.value) }} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-deps`}>{t('new.depends')}</FieldLabel>
              <Input id={`${id}-deps`} value={depends} aria-describedby={`${id}-deps-hint`} onChange={(event) => { setDepends(event.target.value) }} />
              <FieldDescription id={`${id}-deps-hint`}>{t('new.dependsHint')}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-refs`}>{t('new.refs')}</FieldLabel>
              <Input id={`${id}-refs`} value={refs} aria-describedby={`${id}-refs-hint`} onChange={(event) => { setRefs(event.target.value) }} />
              <FieldDescription id={`${id}-refs-hint`}>{t('new.refsHint')}</FieldDescription>
            </Field>
            <ActorField t={t} id={`${id}-actor`} value={who} onChange={setWho} invalid={touched && actorProblem(who)} />
            {error === undefined ? null : <p className={css.drawerError} role="alert">{error}</p>}
          </FieldGroup>
        </form>
      </PortalContainerProvider>
    </Modal>
  )
}
