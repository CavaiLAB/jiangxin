import type { AuthorizedClientApp } from './api'
import { createApplicationCatalog, type JxPageDescriptor, type NativeApplication } from '@jx/platform/contracts'

// 业务与平台可插拔应用集中在 platform/apps/*，随构建产物装配或经 VITE_JX_CONSOLE_APPS 按需裁剪。外部应用仍由授权目录提供入口。
const entries = import.meta.glob<NativeApplication>('../../../../platform/apps/*/src/application.ts', { eager: true, import: 'default' })

function filterBundledApplications(all: readonly NativeApplication[]): NativeApplication[] {
  const raw = (import.meta.env?.VITE_JX_CONSOLE_APPS as string | undefined)?.trim()
  if (!raw || raw === 'all' || raw === '*') return [...all]
  if (raw === 'none' || raw === 'minimal' || raw === 'base') return []
  const picked = new Set(raw.split(',').map(s => s.trim()).filter(Boolean))
  return all.filter(app => picked.has(app.manifest.code))
}

export const nativeApplications = filterBundledApplications(Object.values(entries))
export const { apps: applicationManifests, routes: applicationRoutes } = createApplicationCatalog(nativeApplications)

// 新版身份服务将模型与额度菜单移到统一模型网关，旧部署仍沿用各自的应用授权。
// 只接受已知的内置菜单映射，不把任意应用返回的同名菜单当成页面授权。
const gatewayMenus = new Set([
  'inference.models', 'inference.playground', 'inference.vault', 'inference.usage',
  'inference.limits', 'intel.analytics', 'intel.quotas',
])

export function assignGatewayMenus(pages: readonly JxPageDescriptor[], apps: readonly AuthorizedClientApp[]) {
  const gateway = apps.find(app => app.code === 'ai_gateway' && app.deliveryMode === 'builtin_plugin' && app.enabled !== false)
  if (!gateway?.menus?.length) return pages
  const assigned = new Set(gateway.menus.map(menu => menu.code))
  return pages.map(page => {
    if (page.appCode !== 'compute_inference' && page.appCode !== 'intelligence_center') return page
    if (!page.menuCode || !gatewayMenus.has(page.menuCode) || !assigned.has(page.menuCode)) return page
    return { ...page, appCode: gateway.code, group: gateway.name }
  })
}

export const englishApps: Record<string, string> = {
  ai_gateway: 'Model Gateway',
  intelligence_center: 'Intelligence', compute_inference: 'Compute & Inference',
  k3s_observability: 'Cluster Observability', ota_market: 'OTA Marketplace',
  dsh_client: 'DSH Client', prod_collab: 'Production Collaboration',
}

export function applicationClients(send: typeof fetch) {
  return Object.fromEntries(nativeApplications.map(app => [app.clientKey, app.createClient(send)]))
}
