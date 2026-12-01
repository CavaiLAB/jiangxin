/**
 * 班次交接页面：主区域里的一整页。上面一张表单新增一条，下面一张表列出全部记录。
 *
 * 用到的组件：
 *   - DSH 自带的（@deepseek-ai/dsh-client-ui-primitives）：按钮 Button、输入框 Input、图标；
 *   - @jx/ui-kit 补的：表单排版 Field 一组、单选组 RadioGroup、数据表格 DataTable、提示条 Notice。
 * 颜色、圆角只用 DSH 的 --dsw-* 变量（见 HandoverPage.module.css），深浅两种主题和匠心的配色都自动跟着走。
 * 界面上的字都用 t('键') 从词典里取（见 locales.ts）。
 *
 * 组件拿不到插件上下文：读写数据的两个函数是注册插槽时通过 inject 交进来的（见 index.tsx）。
 */
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Button, IconPlusOutlineRegular, IconRefreshOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import {
  DataTable, Field, FieldError, FieldGroup, FieldLabel, Notice, RadioGroup, RadioGroupItem,
  type DataTableColumn, type DataTableLabels,
} from '@jx/ui-kit'
import { LIMIT, SHIFTS, type Handover, type NewHandover, type Shift } from '../shared/protocol.ts'
import css from './HandoverPage.module.css'

/** 调接口的结果：成功带数据，失败带一句能给人看的话。 */
export type Result<T> = { ok: true; value: T } | { ok: false; message: string }

/** 注册插槽时交给页面的东西。 */
export interface HandoverInjected {
  /** 列出全部记录，最新的在前。 */
  list: () => Promise<Result<Handover[]>>
  /** 新增一条，返回新的那条。 */
  add: (input: NewHandover) => Promise<Result<Handover>>
}

/** 页面的全部属性：DSH 给的运行时属性、翻译函数 t，加上 inject 交进来的函数。 */
export type HandoverPageProps =
  PropsRuntime<'main'> & PropsLocale<'jx.hello-plugin'> & InjectFace<HandoverInjected>

/**
 * 画班次交接页面。
 * @param props 翻译函数和读写数据的函数。
 * @returns 页面。
 */
export function HandoverPage({ t, list, add }: HandoverPageProps): ReactNode {
  const id = useId()
  const [items, setItems] = useState<Handover[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()
  // 表单里的三项，和没填的提示。
  const [shift, setShift] = useState<Shift>('morning')
  const [handoverBy, setHandoverBy] = useState('')
  const [content, setContent] = useState('')
  const [missing, setMissing] = useState({ handoverBy: false, content: false })
  const [saving, setSaving] = useState(false)

  const reload = useCallback(async () => {
    setLoading(true)
    const result = await list()
    setLoading(false)
    if (result.ok) {
      setItems(result.value)
      setError(undefined)
    } else {
      setError(t('error.load', { reason: result.message }))
    }
  }, [list, t])

  // 页面打开时读一次。
  useEffect(() => { void reload() }, [reload])

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const empty = { handoverBy: handoverBy.trim() === '', content: content.trim() === '' }
    setMissing(empty)
    if (empty.handoverBy || empty.content) return
    setSaving(true)
    const result = await add({ shift, handoverBy, content })
    setSaving(false)
    if (!result.ok) {
      setError(t('error.save', { reason: result.message }))
      return
    }
    // 存上了：清空交接事项（班次和交接人留着，接着记下一条方便），新的一条放到表格最上面。
    setError(undefined)
    setContent('')
    setItems(previous => [result.value, ...previous])
  }

  const columns = useMemo((): DataTableColumn<Handover>[] => [
    {
      id: 'createdAt', title: t('column.createdAt'), width: 176,
      render: row => new Date(row.createdAt).toLocaleString(t('date.locale')),
    },
    { id: 'shift', title: t('column.shift'), width: 80, render: row => t(`shift.${row.shift}`) },
    { id: 'handoverBy', title: t('column.handoverBy'), width: 112 },
    { id: 'content', title: t('column.content') },
  ], [t])

  const labels = useMemo((): DataTableLabels => ({
    loading: t('table.loading'),
    empty: t('table.empty'),
    selectAll: t('table.selectAll'),
    selectRow: index => t('table.selectRow', { index: index + 1 }),
    sortBy: title => t('table.sortBy', { title }),
  }), [t])

  return (
    // jx-surface：匠心自己页面的范围（见 docs/16-design.md 第 3.1 节），占位文字在这个范围里会深一档。
    <div className={`${css.page} jx-surface`} data-jx-hello-plugin>
      <div className={css.scroll}>
        <div className={css.card}>
          <header className={css.heading}>
            <div>
              <h1>{t('title')}</h1>
              <p>{t('description')}</p>
            </div>
            <Button variant="outline" size="sm" icon={<IconRefreshOutlineRegular size={16} />} disabled={loading} onClick={() => { void reload() }}>
              {t('refresh')}
            </Button>
          </header>

          <form className={css.form} onSubmit={(event) => { void submit(event) }} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel id={`${id}-shift`}>{t('form.shift')}</FieldLabel>
                <RadioGroup
                  value={shift}
                  onValueChange={(value) => { setShift(value as Shift) }}
                  aria-labelledby={`${id}-shift`}
                  className="jx:flex jx:flex-wrap jx:gap-x-6"
                >
                  {SHIFTS.map(item => (
                    <label key={item} className={css.radio}>
                      <RadioGroupItem value={item} />
                      {t(`shift.${item}`)}
                    </label>
                  ))}
                </RadioGroup>
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-by`}>{t('form.handoverBy')}</FieldLabel>
                <Input
                  id={`${id}-by`}
                  value={handoverBy}
                  onChange={(event) => { setHandoverBy(event.target.value) }}
                  placeholder={t('form.handoverBy.placeholder')}
                  maxLength={LIMIT.handoverBy}
                  aria-invalid={missing.handoverBy}
                  aria-describedby={missing.handoverBy ? `${id}-by-error` : undefined}
                />
                <FieldError id={`${id}-by-error`}>{missing.handoverBy ? t('form.required') : null}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-content`}>{t('form.content')}</FieldLabel>
                <Input
                  id={`${id}-content`}
                  value={content}
                  onChange={(event) => { setContent(event.target.value) }}
                  placeholder={t('form.content.placeholder')}
                  maxLength={LIMIT.content}
                  aria-invalid={missing.content}
                  aria-describedby={missing.content ? `${id}-content-error` : undefined}
                />
                <FieldError id={`${id}-content-error`}>{missing.content ? t('form.required') : null}</FieldError>
              </Field>
              <div>
                <Button type="submit" variant="primary" icon={<IconPlusOutlineRegular size={16} />} disabled={saving}>
                  {t('form.submit')}
                </Button>
              </div>
            </FieldGroup>
          </form>

          {error === undefined ? null : <Notice tone="danger" className={css.notice}>{error}</Notice>}

          <DataTable columns={columns} rows={items} getRowId={getId} label={t('table.label')} labels={labels} loading={loading} />
        </div>
      </div>
    </div>
  )
}

/** 行的标识。写在组件外面，引用才稳定，表格不用每次重算。 */
function getId(row: Handover): string {
  return row.id
}
