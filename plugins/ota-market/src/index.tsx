import manifest from '../application.json'
import { useCallback, useState, type ComponentType } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Boxes, Cpu, FolderGit2, History, Layers, LayoutDashboard, RefreshCw, ShieldCheck, type LucideIcon,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import { createOtaMarketApi, type OtaMarketApi } from './api'
import { OtaAppsView } from './apps'
import { OtaBundlesView } from './bundles'
import { OtaDevicesView } from './devices'
import { OtaGroupsView } from './groups'
import { OtaOperationsView } from './operations'
import { OtaOverviewView } from './overview'
import { OtaSettingsView } from './settings'
import type { OtaButtonCode, OtaMenuCode } from './types'
import { OtaBadge, OtaLoadBoundary, useOtaLoad, type OtaViewProps } from './ui'
import './ota-market.css'

export * from './types'
export { createOtaMarketApi, OtaApiError, OTA_API_BASE, type OtaMarketApi } from './api'

export const OTA_MARKET_APP_CODE = manifest.code

const views: Record<OtaMenuCode, { Icon: LucideIcon; View: ComponentType<OtaViewProps> }> = {
  'ota.overview': { Icon: LayoutDashboard, View: OtaOverviewView },
  'ota.apps': { Icon: Boxes, View: OtaAppsView },
  'ota.bundles': { Icon: Layers, View: OtaBundlesView },
  'ota.groups': { Icon: FolderGit2, View: OtaGroupsView },
  'ota.devices': { Icon: Cpu, View: OtaDevicesView },
  'ota.operations': { Icon: History, View: OtaOperationsView },
  'ota.settings': { Icon: ShieldCheck, View: OtaSettingsView },
}

export const otaMarketPages = manifest.menus.map(({ id, code, name }) => {
  const menuCode = code as OtaMenuCode
  if (!Object.hasOwn(views, menuCode)) throw new Error('清单缺少对应视图 ' + code)
  return { id, menuCode, label: name, ...views[menuCode] }
})

export function makeOtaMarketPage(
  api: OtaMarketApi,
  label: string,
  View: ComponentType<OtaViewProps>,
) {
  return function OtaMarketPage({ navigate, onAccessError }: JxPageProps) {
    const [revision, setRevision] = useState(0)
    const loadMe = useCallback((signal: AbortSignal) => api.me(signal), [api])
    const meState = useOtaLoad(loadMe, revision)

    return (
      <section className="jx-content-wrapper vertical ota-workbench" aria-label={`OTA 软件市场 · ${label}`}>
        <h1 className="jx-visually-hidden">{label}</h1>
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-toolbar-group">
            <strong className="jx-inline-entity-heading">{label}</strong>
            {meState.kind === 'ready' && meState.data.tenantName && (
              <OtaBadge tone="brand">{meState.data.tenantName}</OtaBadge>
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

        <div className="jx-plugin-catalog-scroll ota-workbench-body">
          <OtaLoadBoundary state={meState} onAccessError={onAccessError}>
            {me => {
              const can = (button: OtaButtonCode) => me.isAdministrator || me.buttons.includes(button)
              return (
                <View
                  key={revision}
                  api={api}
                  me={me}
                  can={can}
                  navigate={navigate}
                  onAccessError={onAccessError}
                  refreshShell={() => setRevision(v => v + 1)}
                />
              )
            }}
          </OtaLoadBoundary>
        </div>
      </section>
    )
  }
}

export const otaMarketPlugin = {
  name: 'jx.ota-market',
  inject: ['jx.pages'] as const,
  apply(ctx: Context) {
    const api = (ctx as Partial<Record<'jx.otaMarketApi', OtaMarketApi>>)['jx.otaMarketApi'] ?? createOtaMarketApi()
    otaMarketPages.forEach(({ id, menuCode, label, Icon, View }, index) => {
      const Component = makeOtaMarketPage(api, label, View)
      ctx.effect(
        () =>
          ctx['jx.pages'].register({
            id,
            routes: [id],
            appCode: OTA_MARKET_APP_CODE,
            menuCode,
            group: manifest.name,
            label,
            order: 200 + index,
            icon: () => <Icon aria-hidden="true" />,
            Component,
          }),
        'jx.ota-market: ' + id,
      )
    })
  },
}

export default otaMarketPlugin
