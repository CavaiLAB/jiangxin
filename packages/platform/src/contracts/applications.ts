import type { Context } from '@deepseek-ai/cordis'

export interface NativeApplication {
  readonly manifest: {
    schemaVersion: number
    code: string
    name: string
    icon: string
    tone: string
    description?: string
    entryRoute: string
    menus: readonly {
      id: string
      code: string
      name: string
      english: string
      buttons: readonly { code: string; name: string }[]
    }[]
  }
  readonly clientKey: string
  readonly service: string
  readonly createClient: (send?: typeof fetch) => unknown
  readonly plugin: { name: string; inject: readonly ['jx.pages']; apply(ctx: Context): void }
}

/** 仅装配随构建发布的原生应用，服务端授权独立于页面注册。 */
export function createApplicationCatalog(applications: readonly NativeApplication[]) {
  const apps = new Map<string, NativeApplication['manifest']>()
  const routes = new Map<string, string>()
  const keys = new Set<string>()
  for (const { manifest, clientKey, service } of applications) {
    const { code, menus, entryRoute } = manifest
    if (manifest.schemaVersion !== 1 || !/^[a-z][a-z0-9._-]{1,47}$/.test(code) ||
      apps.has(code) || keys.has(clientKey) || keys.has(service) || !menus.some(m => m.id === entryRoute)) {
      throw new Error('应用清单的标识、版本或默认入口无效 ' + code)
    }
    keys.add(clientKey)
    keys.add(service)
    apps.set(code, manifest)
    const grants = new Set<string>()
    for (const menu of menus) {
      if (!/^[a-z][a-z0-9._-]{1,63}$/.test(menu.id) || routes.has(menu.id)) throw new Error('应用路由无效或重复 ' + menu.id)
      routes.set(menu.id, menu.english)
      for (const grant of [menu, ...menu.buttons]) {
        if (!grant.name.trim() || !/^[a-z][a-z0-9._-]{1,63}$/.test(grant.code) || grants.has(grant.code)) {
          throw new Error('应用权限无效或重复 ' + grant.code)
        }
        grants.add(grant.code)
      }
    }
  }
  return { apps, routes }
}
