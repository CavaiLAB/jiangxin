import { createApplicationCatalog, type NativeApplication } from '@jx/platform/contracts'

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

export const englishApps: Record<string, string> = {
  intelligence_center: 'Intelligence', compute_inference: 'Compute & Inference',
  k3s_observability: 'Cluster Observability', ota_market: 'OTA Marketplace',
  dsh_client: 'DSH Client', prod_collab: 'Production Collaboration',
}

export function applicationClients(send: typeof fetch) {
  return Object.fromEntries(nativeApplications.map(app => [app.clientKey, app.createClient(send)]))
}
