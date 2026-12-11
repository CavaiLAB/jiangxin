import { createApplicationCatalog, type NativeApplication } from '@jx/platform/contracts'

// 业务应用随构建产物装配。外部应用仍由授权目录提供入口。
const entries = import.meta.glob<NativeApplication>('../../../../plugins/*/src/application.ts', { eager: true, import: 'default' })
export const nativeApplications = Object.values(entries)
export const { apps: applicationManifests, routes: applicationRoutes } = createApplicationCatalog(nativeApplications)

export function applicationClients(send: typeof fetch) {
  return Object.fromEntries(nativeApplications.map(app => [app.clientKey, app.createClient(send)]))
}
