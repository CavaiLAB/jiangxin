import { isRequestAborted } from '@jx/platform/contracts'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Modal, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageProps } from '@jx/platform/contracts'
import { FormInput, Notice, NoticeDescription, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner, Textarea } from '@jx/ui-kit'
import { CheckCircle2, CircleAlert, Plus, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react'
import {
  RequestError,
  message as formatErrorMessage,
} from './model/api'
import type {
  AppGrantsOverview,
  AppRoleGrantView,
  ComputeInferenceApi,
  ComputeInferenceSpaceItem,
  PlatformModelRole,
  PlatformModelRolesOverview,
} from './client'

export const computeInferencePermissionLabels: Record<string, string> = {
  'upstream:read': '查看模型供应商',
  'upstream:write': '配置模型供应商',
  'upstream:test': '探测模型供应商连通性',
  'model:read': '查看模型目录',
  'model:write': '配置模型与登记候选',
  'model:publish': '开放与下线模型',
  'vault:read': '查看凭据保险库条目',
  'vault:write': '管理与回滚保险库凭据',
  'compute:read': '查看算力概览、监控与计算资源',
  'compute:manage': '暂停与恢复计算节点调度',
  'model-file:read': '查看模型权重文件',
  'model-file:write': '下载模型与登记本地目录',
  'deployment:read': '查看推理服务、实例与调度',
  'deployment:write': '创建推理部署与扩缩副本',
  'deployment:retire': '停止与删除推理部署',
  'deployment:logs': '查看推理实例运行日志',
  'usage:read': '查看用量分析与对账',
  'trace:read': '查看请求追踪耗时明细',
  'limit:read': '查看积分额度策略',
  'limit:write': '配置积分额度与限流策略',
}

type AuthTab = 'platform-roles' | 'workspace-grants'

export function createComputeInferencePermissionsPage(api: ComputeInferenceApi) {
  return function ComputeInferencePermissionsPage({ onAccessError }: JxPageProps) {
    const [tab, setTab] = useState<AuthTab>('platform-roles')
    const [revision, setRevision] = useState(0)

    return (
      <section className="jx-content-wrapper vertical inference-workbench" aria-label="算力与推理 · 权限与角色">
        <h1 className="jx-visually-hidden">权限与角色</h1>
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-toolbar-group" style={{ gap: 12 }}>
            <strong className="jx-inline-entity-heading">权限与角色</strong>
            <SegmentedTabs
              size="sm"
              label="算力与推理授权维度"
              value={tab}
              onChange={setTab}
              items={[
                { value: 'platform-roles', label: '平台推理角色', id: 'ci-auth-tab-platform', panelId: 'ci-auth-panel' },
                { value: 'workspace-grants', label: '空间应用授权', id: 'ci-auth-tab-workspace', panelId: 'ci-auth-panel' },
              ]}
            />
          </div>
          <div className="jx-toolbar-group">
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => setRevision(v => v + 1)}
            >
              刷新
            </Button>
          </div>
        </div>

        <div id="ci-auth-panel" className="jx-plugin-catalog-scroll inference-body" style={{ display: 'grid', gap: 16 }}>
          {tab === 'platform-roles' ? (
            <PlatformRolesSection key={revision} api={api} onAccessError={onAccessError} />
          ) : (
            <WorkspaceAppGrantsSection key={revision} api={api} onAccessError={onAccessError} />
          )}
        </div>
      </section>
    )
  }
}

function PlatformRolesSection({
  api,
  onAccessError,
}: {
  api: ComputeInferenceApi
  onAccessError(error: unknown): void
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [data, setData] = useState<PlatformModelRolesOverview | null>(null)
  const [editing, setEditing] = useState<PlatformModelRole | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    setError('')
    void api.platformModelRoles(abort.signal).then(
      res => {
        if (abort.signal.aborted) return
        setData(res)
        setLoading(false)
      },
      err => {
        if (isRequestAborted(err, abort.signal)) return
        if (err instanceof RequestError && err.status === 401) {
          onAccessError(err)
          return
        }
        setError(
          err instanceof RequestError && err.status === 403
            ? '需要平台超级管理员权限才能管理平台级算力与推理角色。您可切换至「空间应用授权」配置本空间成员访问权限。'
            : formatErrorMessage(err),
        )
        setLoading(false)
      },
    )
    return () => abort.abort()
  }, [api, onAccessError, reloadTick])

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (busy) return
      const fd = new FormData(event.currentTarget)
      const code = String(fd.get('code') ?? '').trim()
      if (!code) {
        setFormError('请填写角色编码。')
        return
      }
      const members = String(fd.get('members') ?? '')
        .split(/\s+/)
        .map(s => s.trim())
        .filter(Boolean)
      const permissions = fd.getAll('permission').map(String)
      setBusy(true)
      setFormError('')
      try {
        await api.savePlatformModelRole({ code, permissions, members })
        setEditing(null)
        setNotice(`已保存平台推理角色「${code}」。`)
        setReloadTick(v => v + 1)
      } catch (err) {
        if (err instanceof RequestError && err.status === 401) {
          onAccessError(err)
          return
        }
        setFormError(formatErrorMessage(err))
      } finally {
        setBusy(false)
      }
    },
    [api, busy, onAccessError],
  )

  if (loading) {
    return (
      <div className="console-status" role="status" aria-busy="true">
        <Spinner />
        <span>正在读取平台推理角色…</span>
      </div>
    )
  }

  if (error) {
    return (
      <Notice tone="danger" role="alert">
        <CircleAlert aria-hidden="true" />
        <NoticeDescription>{error}</NoticeDescription>
      </Notice>
    )
  }

  const roles = data?.roles ?? []
  const permissions = data?.permissions ?? []

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {notice && (
        <Notice tone="neutral" role="status">
          <CheckCircle2 aria-hidden="true" />
          <NoticeDescription>{notice}</NoticeDescription>
        </Notice>
      )}
      <div className="jx-work-toolbar jx-table-action-bar">
        <div className="jx-tools">
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => { setFormError(''); setEditing('new') }}>
            新建平台推理角色
          </Button>
          <span className="jx-muted">算力与推理应用自闭环管理模型供应商、保险库、GPU 节点与推理部署操作权限</span>
        </div>
      </div>

      <div className="jx-table-wrap">
        <table className="jx-table" aria-label="平台推理角色">
          <thead>
            <tr>
              <th>角色编码</th>
              <th>已授权限数</th>
              <th>绑定成员数</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {roles.length === 0 ? (
              <tr>
                <td colSpan={4} className="jx-muted" style={{ textAlign: 'center', padding: '24px 12px' }}>
                  尚未创建自定义平台推理角色（平台超级管理员默认拥有全部权限）
                </td>
              </tr>
            ) : (
              roles.map(role => (
                <tr key={role.code}>
                  <td><code>{role.code}</code></td>
                  <td><Tag tone="info">{role.permissions.length} 项权限</Tag></td>
                  <td>{role.members.length} 人</td>
                  <td>
                    <Button size="sm" variant="ghost" onClick={() => { setFormError(''); setEditing(role) }}>
                      编辑授权
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal
          open
          title={editing === 'new' ? '新建平台推理角色' : '编辑平台推理角色'}
          closeLabel="关闭"
          onClose={() => { if (!busy) setEditing(null) }}
          className="jx-work-modal jx-work-modal-wide"
        >
          <form onSubmit={e => void handleSubmit(e)} style={{ display: 'grid', gap: 14 }}>
            <label style={{ display: 'grid', gap: 6 }}>
              <span>角色编码</span>
              <FormInput
                name="code"
                defaultValue={editing === 'new' ? '' : editing.code}
                placeholder="platform.inference"
                readOnly={editing !== 'new'}
                required
              />
            </label>
            <label style={{ display: 'grid', gap: 6 }}>
              <span>平台用户标识</span>
              <Textarea
                name="members"
                rows={3}
                defaultValue={editing === 'new' ? '' : editing.members.join('\n')}
                placeholder="一行一个用户标识（PersonId / Subject）"
              />
            </label>
            <fieldset style={{ border: '1px solid var(--dsw-alias-border-l1, #e2e8f0)', borderRadius: 8, padding: 12 }}>
              <legend style={{ padding: '0 6px', fontWeight: 600 }}>算力与推理权限</legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
                {permissions.map(code => {
                  const shortCode = code.replace(/^kun\.model-gateway:/, '')
                  return (
                    <label key={code} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <input
                        type="checkbox"
                        name="permission"
                        value={code}
                        defaultChecked={editing !== 'new' && editing.permissions.includes(code)}
                      />
                      <span>{computeInferencePermissionLabels[shortCode] ?? code}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
            {formError && (
              <p className="jx-work-status" role="alert">{formError}</p>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>取消</Button>
              <Button type="submit" variant="primary" disabled={busy}>{busy ? '正在保存…' : '保存'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

function WorkspaceAppGrantsSection({
  api,
  onAccessError,
}: {
  api: ComputeInferenceApi
  onAccessError(error: unknown): void
}) {
  const [spaces, setSpaces] = useState<ComputeInferenceSpaceItem[]>([])
  const [tenantId, setTenantId] = useState('')
  const [grants, setGrants] = useState<AppGrantsOverview | null>(null)
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [appAuthorized, setAppAuthorized] = useState(false)
  const [checkedMenus, setCheckedMenus] = useState<string[]>([])
  const [checkedButtons, setCheckedButtons] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    void api.spaces(abort.signal).then(
      res => {
        if (abort.signal.aborted) return
        setSpaces(res.items)
        const first = res.items[0]?.tenantId ?? ''
        setTenantId(prev => (prev && res.items.some(s => s.tenantId === prev) ? prev : first))
        if (!first) setLoading(false)
      },
      err => {
        if (isRequestAborted(err, abort.signal)) return
        if (err instanceof RequestError && err.status === 401) { onAccessError(err); return }
        setError(formatErrorMessage(err))
        setLoading(false)
      },
    )
    return () => abort.abort()
  }, [api, onAccessError])

  const applyRoleSelection = useCallback((role: AppRoleGrantView | undefined) => {
    if (!role) return
    setSelectedRoleId(role.roleId)
    setAppAuthorized(role.appAuthorized)
    setCheckedMenus(role.menuCodes)
    setCheckedButtons(role.buttonCodes)
  }, [])

  useEffect(() => {
    if (!tenantId) return
    const abort = new AbortController()
    setLoading(true)
    setError('')
    void api.appGrants(tenantId, abort.signal).then(
      res => {
        if (abort.signal.aborted) return
        setGrants(res)
        const target = res.roles.find(r => r.roleId === selectedRoleId) ?? res.roles[0]
        applyRoleSelection(target)
        setLoading(false)
      },
      err => {
        if (isRequestAborted(err, abort.signal)) return
        if (err instanceof RequestError && err.status === 401) { onAccessError(err); return }
        setError(err instanceof RequestError && err.status === 404 ? '当前服务端尚未启用空间应用独立授权接口。' : formatErrorMessage(err))
        setLoading(false)
      },
    )
    return () => abort.abort()
  }, [api, tenantId, onAccessError, applyRoleSelection])

  async function saveRoleGrant() {
    if (!tenantId || !selectedRoleId || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const updated = await api.saveAppRoleGrant(tenantId, {
        roleId: selectedRoleId,
        appAuthorized,
        menuCodes: checkedMenus,
        buttonCodes: checkedButtons,
      })
      setGrants(updated)
      const target = updated.roles.find(r => r.roleId === selectedRoleId)
      applyRoleSelection(target)
      setNotice(`已更新角色「${target?.roleName ?? selectedRoleId}」在算力与推理应用中的授权。`)
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) { onAccessError(err); return }
      setError(formatErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="console-status" role="status" aria-busy="true">
        <Spinner />
        <span>正在加载空间角色授权…</span>
      </div>
    )
  }

  if (!spaces.length) {
    return <Notice tone="neutral"><ShieldCheck aria-hidden="true" /><NoticeDescription>当前尚无企业空间可配置空间级授权。</NoticeDescription></Notice>
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {error && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{error}</NoticeDescription></Notice>}
      {notice && <Notice tone="neutral" role="status"><CheckCircle2 aria-hidden="true" /><NoticeDescription>{notice}</NoticeDescription></Notice>}

      <div className="jx-work-toolbar jx-table-action-bar">
        <div className="jx-tools" style={{ gap: 12 }}>
          {spaces.length > 1 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <span>企业空间</span>
              <Select value={tenantId} items={spaces.map(s => ({ value: s.tenantId, label: s.name }))}
                onValueChange={id => { if (id) setTenantId(id) }}>
                <SelectTrigger aria-label="选择企业空间"><SelectValue /></SelectTrigger>
                <SelectContent>{spaces.map(s => <SelectItem key={s.tenantId} value={s.tenantId}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>
          )}
          {grants && grants.roles.length > 0 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <span>授权角色</span>
              <Select value={selectedRoleId} items={grants.roles.map(r => ({ value: r.roleId, label: `${r.roleName}（${r.roleCode}）` }))}
                onValueChange={id => applyRoleSelection(grants.roles.find(r => r.roleId === id))}>
                <SelectTrigger aria-label="选择授权角色"><SelectValue /></SelectTrigger>
                <SelectContent>{grants.roles.map(r =>
                  <SelectItem key={r.roleId} value={r.roleId}>{r.roleName}（{r.roleCode}）</SelectItem>)}</SelectContent>
              </Select>
            </label>
          )}
        </div>
        <div className="jx-tools">
          <Button variant="primary" size="sm" icon={<UserCheck size={14} />} disabled={saving || !selectedRoleId} onClick={() => void saveRoleGrant()}>
            {saving ? '正在保存…' : '保存角色授权'}
          </Button>
        </div>
      </div>

      {grants && selectedRoleId && (
        <div style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <input type="checkbox" checked={appAuthorized} onChange={e => setAppAuthorized(e.target.checked)} />
            <span>允许该角色访问「算力与推理」应用</span>
          </label>
          <div className="jx-table-wrap">
            <table className="jx-table" aria-label="算力与推理功能授权表">
              <thead>
                <tr>
                  <th>应用模块</th>
                  <th>操作权限点</th>
                </tr>
              </thead>
              <tbody>
                {grants.menus.map(menu => {
                  const menuChecked = checkedMenus.includes(menu.code)
                  return (
                    <tr key={menu.code}>
                      <td>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={menuChecked}
                            onChange={e => {
                              setCheckedMenus(prev =>
                                e.target.checked ? [...new Set([...prev, menu.code])] : prev.filter(c => c !== menu.code),
                              )
                            }}
                          />
                          <strong>{menu.name}</strong>
                          <code className="jx-muted">{menu.code}</code>
                        </label>
                      </td>
                      <td>
                        {menu.buttons.length === 0 ? (
                          <span className="jx-muted">仅页面查看</span>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                            {menu.buttons.map(btn => (
                              <label key={btn.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                                <input
                                  type="checkbox"
                                  checked={checkedButtons.includes(btn.code)}
                                  onChange={e => {
                                    setCheckedButtons(prev =>
                                      e.target.checked ? [...new Set([...prev, btn.code])] : prev.filter(c => c !== btn.code),
                                    )
                                  }}
                                />
                                <span>{btn.name}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
