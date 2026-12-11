import manifest from '../application.json'
import { useCallback, useState, type ComponentType } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Activity,
  FileSearch,
  GitBranch,
  LayoutDashboard,
  RefreshCw,
  Server,
  Settings2,
  type LucideIcon,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  CLUSTER_OBS_API_BASE,
  CLUSTER_OBS_APP_CODE,
  ClusterObsApiError,
  createClusterObservabilityApi,
  type ClusterObservabilityApi,
} from './api'
import { ObsLogsView } from './logs'
import { ObsMetricsView } from './metrics'
import { ObsNodesView } from './nodes'
import { ObsOverviewView } from './overview'
import { ObsSettingsView } from './settings'
import { ObsTracesView } from './traces'
import type { ClusterObsButtonCode, ClusterObsMenuCode } from './types'
import { ObsBadge, ObsLoadBoundary, type ObsViewProps, useObsLoad } from './ui'
import './cluster-observability.css'

export * from './types'
export {
  CLUSTER_OBS_API_BASE,
  CLUSTER_OBS_APP_CODE,
  ClusterObsApiError,
  createClusterObservabilityApi,
  type ClusterObservabilityApi,
}

const views: Record<ClusterObsMenuCode, { Icon: LucideIcon; View: ComponentType<ObsViewProps> }> = {
  'obs.overview': { Icon: LayoutDashboard, View: ObsOverviewView },
  'obs.nodes': { Icon: Server, View: ObsNodesView },
  'obs.metrics': { Icon: Activity, View: ObsMetricsView },
  'obs.logs': { Icon: FileSearch, View: ObsLogsView },
  'obs.traces': { Icon: GitBranch, View: ObsTracesView },
  'obs.settings': { Icon: Settings2, View: ObsSettingsView },
}

export const clusterObservabilityPages = manifest.menus.map(({ id, code, name }) => {
  const menuCode = code as ClusterObsMenuCode
  if (!Object.hasOwn(views, menuCode)) throw new Error('清单缺少对应视图 ' + code)
  return { id, menuCode, label: name, ...views[menuCode] }
})

// 跨页签共享选中的 TraceId，便于从日志一键跳到调用链瀑布图或反向检索
let sharedFocusTraceId = ''

export function makeClusterObservabilityPage(
  api: ClusterObservabilityApi,
  label: string,
  View: ComponentType<ObsViewProps>,
) {
  return function ClusterObservabilityPage({ navigate, onAccessError }: JxPageProps) {
    const [revision, setRevision] = useState(0)
    const [focusTraceId, setLocalTrace] = useState(() => sharedFocusTraceId)

    const setFocusTraceId = useCallback((next: string) => {
      sharedFocusTraceId = next
      setLocalTrace(next)
    }, [])

    const loadPermissions = useCallback((signal: AbortSignal) => api.permissions(signal), [api])
    const permState = useObsLoad(loadPermissions, revision)

    return (
      <section className="jx-content-wrapper vertical obs-workbench" aria-label={`节点与可观测中心 · ${label}`}>
        <h1 className="jx-visually-hidden">{label}</h1>
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-toolbar-group">
            <strong className="jx-inline-entity-heading">{label}</strong>
            {permState.kind === 'ready' && (
              <ObsBadge tone="brand">
                {permState.data.tenantName || '平台全局运维'}
              </ObsBadge>
            )}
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

        <div className="jx-plugin-catalog-scroll obs-workbench-body">
          <ObsLoadBoundary
            state={permState}
            onAccessError={onAccessError}
            onRetry={() => setRevision(v => v + 1)}
          >
            {me => {
              const can = (button: ClusterObsButtonCode) =>
                me.isAdministrator || me.buttons.includes(button)
              return (
                <View
                  key={revision}
                  api={api}
                  me={me}
                  can={can}
                  navigate={navigate}
                  onAccessError={onAccessError}
                  refreshShell={() => setRevision(v => v + 1)}
                  focusTraceId={focusTraceId}
                  setFocusTraceId={setFocusTraceId}
                />
              )
            }}
          </ObsLoadBoundary>
        </div>
      </section>
    )
  }
}

export const clusterObservabilityPlugin = {
  name: 'jx.cluster-observability',
  inject: ['jx.pages'] as const,
  apply(ctx: Context) {
    const api =
      (ctx as Partial<Record<'jx.clusterObservabilityApi', ClusterObservabilityApi>>)[
        'jx.clusterObservabilityApi'
      ] ?? createClusterObservabilityApi()

    clusterObservabilityPages.forEach(({ id, menuCode, label, Icon, View }, index) => {
      const Component = makeClusterObservabilityPage(api, label, View)
      ctx.effect(
        () =>
          ctx['jx.pages'].register({
            id,
            routes: [id],
            appCode: CLUSTER_OBS_APP_CODE,
            menuCode,
            group: manifest.name,
            label,
            order: 220 + index,
            icon: () => <Icon aria-hidden="true" />,
            Component,
          }),
        'jx.cluster-observability: ' + id,
      )
    })
  },
}

export default clusterObservabilityPlugin
