import { useContext, useEffect, useRef, useState } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { AlertTriangle, CheckCircle2, Download, Trash2, Upload } from 'lucide-react'
import type { ImportCommitResult, ImportEntityType, OperationsApi } from '../api'
import { EmptyBox, Table, useAction, WorkbenchContext } from './workbench'

export interface ColumnSpec {
  key: string
  label: string
  required?: boolean
  sample?: string
}

export const IMPORT_SCHEMAS: Record<ImportEntityType, { title: string; filename: string; columns: ColumnSpec[] }> = {
  organize: {
    title: '组织',
    filename: '组织导入模板.csv',
    columns: [
      { key: 'parentId', label: '上级组织', sample: '根节点' },
      { key: 'orgType', label: '*组织类型', required: true, sample: '部门' },
      { key: 'name', label: '*组织名称', required: true, sample: '数字化制造部' },
      { key: 'code', label: '组织编码', sample: 'dept.digital' },
      { key: 'sortOrder', label: '排序', sample: '10' },
      { key: 'description', label: '说明', sample: '负责智能产线规划与执行' },
    ],
  },
  position: {
    title: '岗位',
    filename: '岗位导入模板.csv',
    columns: [
      { key: 'organizationId', label: '*所属组织', required: true, sample: '数字化制造部' },
      { key: 'parentPositionId', label: '上级岗位', sample: '' },
      { key: 'name', label: '*岗位名称', required: true, sample: '工艺主管岗' },
      { key: 'code', label: '岗位编码', sample: 'pos.process_lead' },
      { key: 'isCondition', label: '岗位约束', sample: '关闭' },
      { key: 'constraintTypes', label: '约束类型', sample: '' },
      { key: 'mutexPositions', label: '互斥岗位', sample: '' },
      { key: 'maxHolders', label: '用户基数', sample: '' },
      { key: 'maxPermissions', label: '权限基数', sample: '' },
      { key: 'prerequisitePositions', label: '先决岗位', sample: '' },
      { key: 'sortOrder', label: '排序', sample: '10' },
      { key: 'description', label: '说明', sample: '车间工艺编制与审签' },
    ],
  },
  user: {
    title: '用户',
    filename: '用户导入模板.csv',
    columns: [
      { key: 'position', label: '所属岗位', sample: '工艺主管岗' },
      { key: 'role', label: '角色', sample: '使用者' },
      { key: 'account', label: '*账户', required: true, sample: 'zhangsan' },
      { key: 'displayName', label: '*姓名', required: true, sample: '张三' },
      { key: 'gender', label: '*性别', required: true, sample: '男' },
      { key: 'email', label: '电子邮箱', sample: 'zhangsan@example.com' },
      { key: 'phone', label: '手机号码', sample: '13800138000' },
      { key: 'rank', label: '职级', sample: 'P6' },
      { key: 'nation', label: '民族', sample: '汉族' },
      { key: 'nativePlace', label: '籍贯', sample: '上海' },
      { key: 'entryDate', label: '入职时间', sample: '2026-01-15' },
      { key: 'certificateType', label: '证件类型', sample: '身份证' },
      { key: 'certificateNumber', label: '证件号码', sample: '' },
      { key: 'education', label: '文化程度', sample: '本科' },
      { key: 'birthday', label: '出生年月', sample: '1994-06-01' },
      { key: 'officePhone', label: '办公电话', sample: '' },
      { key: 'landline', label: '办公座机', sample: '' },
      { key: 'emergencyContact', label: '紧急联系', sample: '' },
      { key: 'emergencyPhone', label: '紧急电话', sample: '' },
      { key: 'postalAddress', label: '通讯地址', sample: '' },
      { key: 'status', label: '*状态', required: true, sample: '启用' },
      { key: 'sortOrder', label: '排序', sample: '0' },
      { key: 'description', label: '说明', sample: '' },
    ],
  },
}

function escapeCsvCell(value: string) {
  if (/[",\r\n]/.test(value)) return '"' + value.replace(/"/g, '""') + '"'
  return value
}

export function triggerCsvDownload(filename: string, columns: ColumnSpec[], rows: Record<string, string>[]) {
  const header = columns.map(c => escapeCsvCell(c.label)).join(',')
  const lines = rows.map(row => columns.map(c => escapeCsvCell(row[c.key] ?? row[c.label] ?? '')).join(','))
  const csv = '\uFEFF' + [header, ...lines].join('\r\n')
  if (typeof URL.createObjectURL !== 'function') return csv
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return csv
}

export function triggerJsonDownload(filename: string, payload: unknown) {
  const text = JSON.stringify(payload, null, 2)
  if (typeof URL.createObjectURL !== 'function') return text
  const blob = new Blob([text], { type: 'application/json;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return text
}

export function parseSpreadsheetText(raw: string, schema: ColumnSpec[]): Record<string, string>[] {
  const clean = raw.replace(/^\uFEFF/, '').trim()
  if (!clean) return []
  const delimiter = clean.split(/\r?\n/)[0]?.includes('\t') ? '\t' : ','
  const matrix: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') inQuotes = false
      else cell += ch
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell.trim()); cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell.trim()); cell = ''
      if (row.some(Boolean)) matrix.push(row)
      row = []
    } else {
      cell += ch
    }
  }
  row.push(cell.trim())
  if (row.some(Boolean)) matrix.push(row)
  if (matrix.length < 2) return []

  const headers = matrix[0]!.map(h => h.replace(/^\*/, '').trim())
  const colByHeader = headers.map((h, idx) => {
    const found = schema.find(c =>
      c.key.toLocaleLowerCase() === h.toLocaleLowerCase() ||
      c.label.replace(/^\*/, '').trim() === h)
    return found?.key ?? schema[idx]?.key ?? h
  })

  return matrix.slice(1).map(cells => {
    const rec: Record<string, string> = {}
    schema.forEach(c => { rec[c.key] = '' })
    cells.forEach((val, idx) => {
      const key = colByHeader[idx]
      if (key) rec[key] = val
    })
    return rec
  })
}

export function BatchImportModal({ type, tenant, api, close, onImported, onError }: {
  type: ImportEntityType
  tenant: string
  api: Partial<OperationsApi>
  close(): void
  onImported(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const spec = IMPORT_SCHEMAS[type]
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [fileName, setFileName] = useState('')
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([])
  const [skipPreview, setSkipPreview] = useState(false)
  const [confirmRemoveFile, setConfirmRemoveFile] = useState(false)
  const [localError, setLocalError] = useState('')
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null)
  const action = useAction(onError)

  async function handleFileSelect(file: File | undefined) {
    if (!file) return
    setLocalError('')
    if (file.size > 500 * 1024) {
      setLocalError('上传文件大小不能超过 500KB。')
      return
    }
    const text = await file.text()
    const rows = parseSpreadsheetText(text, spec.columns)
    if (!rows.length) {
      setLocalError('未解析到有效数据行，请下载模板填写后再上传。')
      return
    }
    if (rows.length > 1000) {
      setLocalError('单次最多支持导入 1000 条记录，请分批导入。')
      return
    }
    setFileName(file.name)
    setParsedRows(rows)
  }

  function downloadTemplate() {
    const sampleRow: Record<string, string> = {}
    for (const col of spec.columns) sampleRow[col.key] = col.sample ?? ''
    triggerCsvDownload(spec.filename, spec.columns, [sampleRow])
  }

  function proceedFromUpload() {
    if (!parsedRows.length) {
      setLocalError('请先上传需要导入的数据文件。')
      return
    }
    setLocalError('')
    if (skipPreview) {
      void submitCommit(parsedRows)
      return
    }
    void action.run(async () => {
      if (api.previewImport) {
        const res = await api.previewImport(tenant, type, parsedRows)
        setParsedRows(res.items.map(i => {
          const normalized: Record<string, string> = {}
          for (const col of spec.columns) normalized[col.key] = i.fields[col.key] ?? ''
          return normalized
        }))
      }
      setStep(1)
    })
  }

  async function submitCommit(rowsToCommit: Record<string, string>[]) {
    if (!rowsToCommit.length) {
      setLocalError('预览数据为空，请返回重新上传文件。')
      return
    }
    await action.run(async () => {
      const res = api.commitImport
        ? await api.commitImport(tenant, type, rowsToCommit)
        : { resultType: 0 as const, successCount: rowsToCommit.length, failCount: 0, failures: [] }
      setCommitResult(res)
      setStep(2)
      if (res.successCount > 0) onImported()
    })
  }

  function exportFailures() {
    if (!commitResult?.failures.length) return
    const cols: ColumnSpec[] = [...spec.columns, { key: 'errorsInfo', label: '异常原因' }]
    const rows = commitResult.failures.map(f => ({ ...f.fields, errorsInfo: f.errorsInfo }))
    triggerCsvDownload(`${spec.title}导入异常数据.csv`, cols, rows)
  }

  return <Modal open={active} title={`批量导入${spec.title}`} closeLabel="关闭导入弹窗" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-xl">
    <div className="jx-import-wizard">
      <ol className="jx-step-bar" aria-label="批量导入步骤">
        <li data-active={step === 0 || undefined} data-done={step > 0 || undefined}><span>1</span>上传文件</li>
        <li data-active={step === 1 || undefined} data-done={step > 1 || undefined}><span>2</span>数据预览</li>
        <li data-active={step === 2 || undefined}><span>3</span>导入数据</li>
      </ol>

      {step === 0 && <div className="jx-import-step-body">
        <div className="jx-import-card">
          <div>
            <strong>下载导入模板</strong>
            <p>请按照标准字段模板填写{spec.title}数据，单次支持 1~1000 条记录（文件小于 500KB）。</p>
          </div>
          <Button type="button" variant="outline" size="sm" icon={<Download size={14} />} onClick={downloadTemplate}>下载模板</Button>
        </div>

        <div className="jx-import-dropzone">
          <Upload size={24} aria-hidden />
          <label className="jx-import-file-trigger">
            <span>点击选择导入文件（支持 .csv / .xlsx / .xls）</span>
            <input type="file" aria-label="上传导入文件" accept=".csv,.txt,.xls,.xlsx" onChange={e => void handleFileSelect(e.target.files?.[0])} />
          </label>
          {fileName && <div className="jx-import-file-pill">
            <span>已选文件：<strong>{fileName}</strong>（共 {parsedRows.length} 条）</span>
            <button type="button" className="jx-clear-link" onClick={() => setConfirmRemoveFile(true)}>移除文件</button>
          </div>}
        </div>

        <div className="jx-import-skip-row">
          <Switch checked={skipPreview} onChange={setSkipPreview} label="跳过数据预览（上传后直接执行导入校验）" />
        </div>

        {(localError || action.error) && <p role="alert" className="jx-picker-error">{localError || action.error}</p>}
        <div className="jx-form-actions">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="button" variant="primary" disabled={action.busy || !parsedRows.length} onClick={proceedFromUpload}>
            {action.busy ? '正在处理…' : '下一步'}
          </Button>
        </div>
      </div>}

      {step === 1 && <div className="jx-import-step-body">
        <p className="jx-muted">共 {parsedRows.length} 条待导入记录，可直接在下方单元格内修改修正或剔除单行。</p>
        <div className="jx-import-preview-scroll">
          <Table label="导入数据预览" columns={[
            '序号',
            ...spec.columns.map(c => c.label),
            '操作',
          ]} rows={parsedRows.map((row, rowIdx) => ({
            id: String(rowIdx),
            cells: [
              rowIdx + 1,
              ...spec.columns.map(col => (
                <input
                  key={col.key}
                  aria-label={`第${rowIdx + 1}行 ${col.label}`}
                  value={row[col.key] ?? ''}
                  onChange={e => {
                    const val = e.target.value
                    setParsedRows(prev => prev.map((r, idx) => idx === rowIdx ? { ...r, [col.key]: val } : r))
                  }}
                />
              )),
              <button type="button" className="jx-remove-link" aria-label={`删除第${rowIdx + 1}行`}
                onClick={() => setParsedRows(prev => prev.filter((_, idx) => idx !== rowIdx))}>
                <Trash2 size={13} aria-hidden />删除
              </button>,
            ],
          }))} />
        </div>
        {(localError || action.error) && <p role="alert" className="jx-picker-error">{localError || action.error}</p>}
        <div className="jx-form-actions">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="button" variant="outline" disabled={action.busy} onClick={() => setStep(0)}>上一步</Button>
          <Button type="button" variant="primary" disabled={action.busy || !parsedRows.length} onClick={() => void submitCommit(parsedRows)}>
            {action.busy ? '正在导入…' : '下一步'}
          </Button>
        </div>
      </div>}

      {step === 2 && commitResult && <div className="jx-import-step-body">
        {commitResult.resultType === 0 ? (
          <div className="jx-import-result-ok" role="status">
            <CheckCircle2 size={36} aria-hidden />
            <h3>批量导入成功</h3>
            <p>成功导入 <strong>{commitResult.successCount}</strong> 条{spec.title}数据。</p>
          </div>
        ) : (
          <div className="jx-import-result-mixed">
            <div className="jx-import-result-summary">
              <div className="jx-tools">
                <AlertTriangle size={18} aria-hidden />
                <span>正常数据条数：<strong className="jx-text-ok">{commitResult.successCount}</strong></span>
                <span>异常数据条数：<strong className="jx-text-err">{commitResult.failCount}</strong></span>
              </div>
              <Button type="button" variant="outline" size="sm" icon={<Download size={14} />} onClick={exportFailures}>
                导出异常数据
              </Button>
            </div>
            <div className="jx-import-preview-scroll">
              <Table label="导入异常明细" columns={[
                '序号',
                ...spec.columns.slice(0, 6).map(c => c.label),
                '异常原因',
              ]} rows={commitResult.failures.map((f, idx) => ({
                id: String(idx),
                cells: [
                  f.rowIndex,
                  ...spec.columns.slice(0, 6).map(col => f.fields[col.key] || '—'),
                  <span className="jx-text-err">{f.errorsInfo}</span>,
                ],
              }))} />
            </div>
          </div>
        )}
        <div className="jx-form-actions">
          <Button type="button" variant="primary" onClick={close}>关闭</Button>
        </div>
      </div>}

      {confirmRemoveFile && <Modal open title="确认移除文件" closeLabel="关闭" onClose={() => setConfirmRemoveFile(false)} className="jx-work-modal">
        <div className="jx-work-form">
          <p>确定移除「{fileName}」？</p>
          <div className="jx-form-actions">
            <Button type="button" variant="outline" onClick={() => setConfirmRemoveFile(false)}>取消</Button>
            <Button type="button" variant="primary" onClick={() => { setFileName(''); setParsedRows([]); setConfirmRemoveFile(false) }}>确定</Button>
          </div>
        </div>
      </Modal>}
    </div>
  </Modal>
}

export function FieldExportModal({ tenant, api, currentOffset, pageSize, close, onError }: {
  tenant: string
  api: Partial<OperationsApi>
  currentOffset: number
  pageSize: number
  close(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const columns = IMPORT_SCHEMAS.user.columns
  const [dataType, setDataType] = useState<'0' | '1'>('0')
  const [checkedKeys, setCheckedKeys] = useState<string[]>(() => columns.map(c => c.key))
  const selectAllRef = useRef<HTMLInputElement>(null)
  const action = useAction(onError)

  const allChecked = checkedKeys.length === columns.length
  const partial = checkedKeys.length > 0 && !allChecked
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = partial
  }, [partial])

  function submitExport() {
    if (!checkedKeys.length) return
    void action.run(async () => {
      const selectedCols = columns.filter(c => checkedKeys.includes(c.key))
      const params = dataType === '0'
        ? { fields: checkedKeys.join(','), offset: currentOffset, limit: pageSize }
        : { fields: checkedKeys.join(',') }
      const res = api.exportData
        ? await api.exportData(tenant, 'user', params)
        : { type: 'user' as const, rows: [] }
      triggerCsvDownload('用户导出数据.csv', selectedCols, res.rows)
      close()
    })
  }

  return <Modal open={active} title="导出用户数据" closeLabel="关闭导出弹窗" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form">
      <fieldset className="jx-check-list">
        <legend>导出方式</legend>
        <label><input type="radio" name="exportMode" checked={dataType === '0'} onChange={() => setDataType('0')} />当前页面数据</label>
        <label><input type="radio" name="exportMode" checked={dataType === '1'} onChange={() => setDataType('1')} />全部页面数据</label>
      </fieldset>

      <fieldset className="jx-check-list">
        <legend>
          <label className="jx-inline-check">
            <input ref={selectAllRef} type="checkbox" checked={allChecked}
              onChange={e => setCheckedKeys(e.target.checked ? columns.map(c => c.key) : [])} />
            全选导出字段（已选 {checkedKeys.length}/{columns.length}）
          </label>
        </legend>
        {columns.map(col => {
          const cleanLabel = col.label.replace(/^\*/, '')
          return <label key={col.key}>
            <input type="checkbox" checked={checkedKeys.includes(col.key)}
              onChange={e => setCheckedKeys(e.target.checked ? [...checkedKeys, col.key] : checkedKeys.filter(k => k !== col.key))} />
            {cleanLabel}
          </label>
        })}
      </fieldset>

      {!checkedKeys.length && <EmptyBox label="请至少勾选 1 个需要导出的字段" />}
      {action.error && <p role="alert">{action.error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={action.busy || !checkedKeys.length} onClick={submitExport}>
          {action.busy ? '正在导出…' : '导出'}
        </Button>
      </div>
    </div>
  </Modal>
}

export async function exportDirectEntityCsv(api: Partial<OperationsApi>, tenant: string, type: 'organize' | 'position', onError: (err: unknown) => void) {
  try {
    const spec = IMPORT_SCHEMAS[type]
    const res = api.exportData ? await api.exportData(tenant, type) : { type, rows: [] }
    triggerCsvDownload(`${spec.title}导出数据.csv`, spec.columns, res.rows)
  } catch (err) {
    onError(err)
  }
}
