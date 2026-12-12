import manifest from '../application.json'
import { createElement, type ComponentType } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { OperationsApi } from '@jx/console-workbench'
import type { JxPageProps } from '@jx/platform/contracts'
import { Activity, BarChart3, Bot, Coins, Cpu, Puzzle, ShieldCheck, type LucideIcon } from 'lucide-react'
import { AgentServices } from './AgentServices'
import { AiUsageAnalytics, SessionTrajectoryModal } from './AiUsageAnalytics'
import { AnalyticsTimeBar, QuotaWatermarkCell, Sparkline } from './AnalyticsWidgets'
import {
  createIntelligenceCenterApi,
  INTELLIGENCE_CENTER_APP_CODE,
  type IntelligenceCenterApi,
} from './client'
import { DataReports } from './DataReports'
import { DshRuntime } from './DshRuntime'
import { IntelligencePermissions } from './permissions'
import { PluginMarketplace } from './PluginMarketplace'
import * as skillPackageUtils from './skill-package-utils'
import { formatCredits, formatDurationCn, formatTokensCn, UsageQuotas } from './UsageQuotas'

export {
  AgentServices,
  AiUsageAnalytics,
  AnalyticsTimeBar,
  createIntelligenceCenterApi,
  DataReports,
  DshRuntime,
  formatCredits,
  formatDurationCn,
  formatTokensCn,
  INTELLIGENCE_CENTER_APP_CODE,
  IntelligencePermissions,
  PluginMarketplace,
  QuotaWatermarkCell,
  SessionTrajectoryModal,
  skillPackageUtils,
  Sparkline,
  UsageQuotas,
  type IntelligenceCenterApi,
}
export * from './skill-package-utils'
export * from './plugin-taxonomy'

export const intelligenceRouteIds = [
  'agent-services',
  'dsh-runtime',
  'plugins',
  'mcp-services',
  'data-reports',
  'ai-usage-analytics',
  'usage-quotas',
  'intelligence-permissions',
] as const

export type IntelligenceRoute = (typeof intelligenceRouteIds)[number]

export function isIntelligenceRoute(route: unknown): route is IntelligenceRoute {
  return typeof route === 'string' && (intelligenceRouteIds as readonly string[]).includes(route)
}

type ViewComponent = ComponentType<JxPageProps & { api: Partial<OperationsApi> }>

const viewsById: Record<
  string,
  { Icon: LucideIcon; View: ViewComponent; extraRoutes?: readonly string[] }
> = {
  'agent-services': { Icon: Bot, View: AgentServices },
  'dsh-runtime': { Icon: Cpu, View: DshRuntime },
  plugins: { Icon: Puzzle, View: PluginMarketplace, extraRoutes: ['mcp-services'] },
  'data-reports': { Icon: BarChart3, View: DataReports },
  'ai-usage-analytics': { Icon: Activity, View: AiUsageAnalytics },
  'usage-quotas': { Icon: Coins, View: UsageQuotas },
  'intelligence-permissions': { Icon: ShieldCheck, View: IntelligencePermissions },
}

export const intelligenceCenterPlugin = {
  name: 'jx.intelligence-center',
  inject: ['jx.pages'] as const,
  apply(ctx: Context) {
    const extras = ctx as Context &
      Partial<{
        'jx.intelligenceCenterApi': IntelligenceCenterApi
        'jx.operationsApi': Partial<OperationsApi>
      }>
    const baseClient = extras['jx.intelligenceCenterApi'] ?? createIntelligenceCenterApi()
    const hostOps = extras['jx.operationsApi']
    const api: Partial<OperationsApi> = hostOps ? { ...baseClient, ...hostOps } : baseClient

    manifest.menus.forEach((menu, index) => {
      const def = viewsById[menu.id]
      if (!def) throw new Error('智能中心清单缺少视图定义 ' + menu.id)
      const routes: readonly [string, ...string[]] = def.extraRoutes
        ? [menu.id, ...def.extraRoutes]
        : [menu.id]
      ctx.effect(
        () =>
          ctx['jx.pages'].register({
            id: menu.id,
            routes,
            appCode: INTELLIGENCE_CENTER_APP_CODE,
            menuCode: menu.code,
            group: manifest.name,
            label: menu.name,
            order: 150 + index,
            icon: () => createElement(def.Icon, { 'aria-hidden': true }),
            Component: (props: JxPageProps) => createElement(def.View, { ...props, api }),
          }),
        'jx.intelligence-center: ' + menu.id,
      )
    })
  },
}

export default intelligenceCenterPlugin
