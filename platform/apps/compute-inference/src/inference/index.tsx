import { useCallback, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Activity, BarChart3, Cpu, Files, Layers3, LayoutDashboard, RefreshCw, Wallet } from 'lucide-react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageProps } from '@jx/platform/contracts'
import { permissionName, type InferenceApi, type Permission } from './api'
import { FilesView } from './analysis'
import { DeploymentsView } from './deployments'
import { ComputeView, MonitoringView, OverviewView, UsageView } from './views'
import { LimitsView } from './limits'
import { ConnectionContext, Feedback, ReadPanel, RefreshContext, SelectField, useRead, type ViewProps } from './ui'
import './inference.css'

export type * from './api'
export { permissionName }

const pages = [
  { id: 'inference-overview', label: '概览', permission: 'compute:read', Icon: LayoutDashboard, View: OverviewView },
  { id: 'inference-monitor', label: '监控', permission: 'compute:read', Icon: Activity, View: MonitoringView },
  { id: 'inference-usage', label: '用量分析', permission: 'usage:read', Icon: BarChart3, View: UsageView },
  { id: 'inference-compute', label: '计算资源', permission: 'compute:read', Icon: Cpu, View: ComputeView },
  { id: 'inference-files', label: '模型文件', permission: 'model-file:read', Icon: Files, View: FilesView },
  { id: 'inference-deployments', label: '推理服务', permission: 'deployment:read', Icon: Layers3, View: DeploymentsView },
  { id: 'inference-limits', label: '积分额度', permission: 'limit:read', Icon: Wallet, View: LimitsView },
] as const

export type InferenceRoute = typeof pages[number]['id']
export function isInferenceRoute(route: unknown): route is InferenceRoute {
  return typeof route === 'string' && pages.some(page => page.id === route)
}

export function makeInferencePage(api: InferenceApi, label: string, permission: Permission, View: React.ComponentType<ViewProps>, needsUpstream = true) {
  return function InferencePage({ onAccessError, navigate }: JxPageProps) {
    const [revision, refresh] = useState(0)
    const [upstream, select] = useState(() => new URLSearchParams(location.search).get('upstream') ?? '')
    const [connected, setConnected] = useState<boolean>()
    const load = useCallback((signal: AbortSignal) => api.access(signal), [api])
    const access = useRead(load, revision)
    const readyData = access.kind === 'ready' ? access.data : null
    const canRead = readyData ? readyData.permissions.includes(permissionName(permission)) : false
    const activeUpstream = readyData
      ? (readyData.upstreams.some(row => row.id === upstream) ? upstream : readyData.upstreams[0]?.id)
      : undefined
    return <section className="jx-content-wrapper vertical inference-workbench" aria-label={label}>
      <h1 className="jx-visually-hidden">{label}</h1>
      <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
        <div className="jx-toolbar-group">
          <strong className="jx-inline-entity-heading">{label}</strong>
          {readyData && canRead && activeUpstream && permission !== 'limit:read' && (
            <div className="inference-toolbar inference-upstream"><SelectField label="推理上游" value={activeUpstream}
              onChange={value => { select(value); setConnected(undefined) }}
              options={readyData.upstreams.map(item => ({ value: item.id, label: item.label }))} />
              <Tag tone={connected ? 'success' : 'neutral'}>{connected === undefined ? '正在连接' : connected ? '连接正常' : '连接异常'}</Tag>
            </div>
          )}
        </div>
        <div className="jx-toolbar-group">
          <Button variant="outline" size="sm" onClick={() => refresh(value => value + 1)} icon={<RefreshCw size={14} />}>刷新</Button>
        </div>
      </div>
      <div className="jx-plugin-catalog-scroll inference-body">
        <ReadPanel state={access} permission={permission} onAccessError={onAccessError}>{data => {
          const allowed = (value: Permission) => data.permissions.includes(permissionName(value))
          if (!allowed(permission)) return <Feedback danger>缺少权限 {permissionName(permission)}</Feedback>
          const active = data.upstreams.some(row => row.id === upstream) ? upstream : data.upstreams[0]?.id
          if (!active && needsUpstream) return <Feedback>请在模型服务中登记 GPUWorks 管理连接。</Feedback>
          return <RefreshContext.Provider value={revision}><ConnectionContext.Provider value={setConnected}>
            <View key={active} api={api} upstream={active ?? ''} upstreamLabel={data.upstreams.find(row => row.id === active)?.label}
              navigate={navigate} allowed={allowed} onAccessError={onAccessError} />
          </ConnectionContext.Provider></RefreshContext.Provider>
        }}</ReadPanel>
      </div>
    </section>
  }
}

export const inferencePlugin = {
  name: 'jx.inference',
  inject: ['jx.pages', 'jx.inferenceApi'] as const,
  apply(ctx: Context) {
    pages.forEach(({ id, label, permission, Icon, View }, index) => {
      const Component = makeInferencePage(ctx['jx.inferenceApi'], label, permission, View, id !== 'inference-usage' && id !== 'inference-limits')
      ctx.effect(() => ctx['jx.pages'].register({
        id, label, permission: permissionName(permission), routes: [id], group: '算力与推理', order: 22 + index,
        icon: () => <Icon aria-hidden="true" />, Component,
      }), 'jx.inference: ' + id)
    })
  },
}
