import { useCallback, useEffect, useState } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  Badge,
  EmptyBox,
  ReadStatus,
  required,
  SpacePicker,
  useAction,
  useRead,
  useSpace,
  Workspace,
  type AppGrantRoleEntry,
  type EnterpriseSpace,
  type OperationsApi,
} from '@jx/console-workbench'
import { RefreshCw, UserCheck } from 'lucide-react'
import { INTELLIGENCE_CENTER_APP_CODE } from './client'

export function IntelligencePermissions({
  api,
  onAccessError,
}: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  return (
    <Workspace title="权限与授权">
      <ReadStatus state={space.spaces} />
      {space.tenant ? (
        <IntelligencePermissionsWorkbench
          key={space.tenant}
          tenant={space.tenant}
          spaces={space.items}
          locked={space.locked}
          selectSpace={space.select}
          api={api}
          onError={onAccessError}
        />
      ) : (
        !space.spaces.pending && <EmptyBox label="暂无企业空间" />
      )}
    </Workspace>
  )
}

function IntelligencePermissionsWorkbench({
  tenant,
  spaces,
  locked,
  selectSpace,
  api,
  onError,
}: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  onError(error: unknown): void
}) {
  const grantsState = useRead(
    JSON.stringify(['intel-app-grants', tenant]),
    signal => api.appGrants?.(tenant, INTELLIGENCE_CENTER_APP_CODE, signal),
    onError,
  )
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [appAuthorized, setAppAuthorized] = useState(false)
  const [menuCodes, setMenuCodes] = useState<string[]>([])
  const [buttonCodes, setButtonCodes] = useState<string[]>([])
  const [agentServiceIds, setAgentServiceIds] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const saveAction = useAction(onError)

  const applyRole = useCallback((role: AppGrantRoleEntry | undefined) => {
    if (!role) return
    setSelectedRoleId(role.roleId)
    setAppAuthorized(role.appAuthorized)
    setMenuCodes(role.menuCodes)
    setButtonCodes(role.buttonCodes)
    setAgentServiceIds(role.agentServiceIds ?? [])
  }, [])

  useEffect(() => {
    const roles = grantsState.data?.roles ?? []
    if (!roles.length) return
    const matched = roles.find(r => r.roleId === selectedRoleId) ?? roles[0]
    applyRole(matched)
  }, [grantsState.data?.roles, selectedRoleId, applyRole])

  async function handleSave() {
    if (!selectedRoleId) return
    setNotice('')
    await saveAction.run(async () => {
      const next = await required(api.saveAppRoleGrant)(tenant, INTELLIGENCE_CENTER_APP_CODE, {
        roleId: selectedRoleId,
        appAuthorized,
        menuCodes,
        buttonCodes,
        agentServiceIds,
      })
      const target = next.roles.find(r => r.roleId === selectedRoleId)
      applyRole(target)
      grantsState.refresh()
      setNotice(`已保存角色「${target?.roleName ?? selectedRoleId}」在智能中心的访问与智能体服务授权。`)
    })
  }

  const data = grantsState.data

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
        <div className="jx-tools" style={{ gap: 12 }}>
          <strong className="jx-inline-entity-heading">智能中心应用内授权</strong>
          <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
          {data && data.roles.length > 0 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <span>授权角色</span>
              <select
                aria-label="选择智能中心授权角色"
                value={selectedRoleId}
                onChange={e => applyRole(data.roles.find(r => r.roleId === e.target.value))}
              >
                {data.roles.map(r => (
                  <option key={r.roleId} value={r.roleId}>
                    {r.roleName}（{r.roleCode}）
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="jx-tools">
          <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} onClick={grantsState.refresh}>
            刷新
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<UserCheck size={14} />}
            disabled={saveAction.busy || !selectedRoleId}
            onClick={() => void handleSave()}
          >
            {saveAction.busy ? '正在保存…' : '保存角色授权'}
          </Button>
        </div>
      </div>

      <ReadStatus state={grantsState} />
      {saveAction.error && <p className="jx-work-status" role="alert">{saveAction.error}</p>}
      {notice && <p className="jx-work-status" role="status">{notice}</p>}

      {data && selectedRoleId && (
        <div style={{ display: 'grid', gap: 16 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <input type="checkbox" checked={appAuthorized} onChange={e => setAppAuthorized(e.target.checked)} />
            <span>允许该角色访问「智能中心」应用</span>
            <Badge tone={appAuthorized ? 'green' : 'neutral'}>{appAuthorized ? '已开通' : '未开通'}</Badge>
          </label>

          <div className="jx-table-wrap">
            <table className="jx-table" aria-label="智能中心模块与动作授权">
              <thead>
                <tr>
                  <th>智能中心模块</th>
                  <th>动作与按钮权限</th>
                </tr>
              </thead>
              <tbody>
                {data.menus.map(menu => (
                  <tr key={menu.code}>
                    <td>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={menuCodes.includes(menu.code)}
                          onChange={e =>
                            setMenuCodes(prev =>
                              e.target.checked ? [...new Set([...prev, menu.code])] : prev.filter(c => c !== menu.code),
                            )
                          }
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
                                checked={buttonCodes.includes(btn.code)}
                                onChange={e =>
                                  setButtonCodes(prev =>
                                    e.target.checked ? [...new Set([...prev, btn.code])] : prev.filter(c => c !== btn.code),
                                  )
                                }
                              />
                              <span>{btn.name}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {Array.isArray(data.agentServices) && data.agentServices.length > 0 && (
            <div className="jx-table-wrap">
              <table className="jx-table" aria-label="智能体服务调用授权">
                <thead>
                  <tr>
                    <th>智能体服务</th>
                    <th>编码</th>
                    <th>调用授权</th>
                  </tr>
                </thead>
                <tbody>
                  {data.agentServices.map(svc => (
                    <tr key={svc.id}>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <strong>{svc.name}</strong>
                          {svc.type === 'builtin' && <Tag tone="neutral">内置</Tag>}
                        </span>
                      </td>
                      <td><code>{svc.code}</code></td>
                      <td>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="checkbox"
                            checked={agentServiceIds.includes(svc.id)}
                            onChange={e =>
                              setAgentServiceIds(prev =>
                                e.target.checked ? [...new Set([...prev, svc.id])] : prev.filter(id => id !== svc.id),
                              )
                            }
                          />
                          <span>允许调用该智能体</span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
