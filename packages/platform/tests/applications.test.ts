import { describe, expect, it } from 'vitest'
import { createApplicationCatalog, type NativeApplication } from '../src/contracts/applications'

function application(code: string): NativeApplication {
  const entryRoute = code + '-index'
  return {
    manifest: {
      schemaVersion: 1, code, name: '示例', icon: 'bi:app', tone: 'blue', entryRoute,
      menus: [{
        id: entryRoute, code: 'overview', name: '总览', english: 'Overview',
        buttons: [{ code: 'edit', name: '编辑' }],
      }],
    },
    clientKey: code,
    service: 'jx.' + code,
    createClient: () => ({}),
    plugin: { name: code, inject: ['jx.pages'], apply() {} },
  }
}

describe('管理端原生应用清单', () => {
  it('按编码发现应用和路由，允许各个应用独立拥有同名权限', () => {
    const first = application('first')
    const second = application('second')
    const { apps, routes } = createApplicationCatalog([first, second])
    expect([...apps.keys()]).toEqual(['first', 'second'])
    expect(apps.get('second')).toEqual(second.manifest)
    expect([...routes.entries()]).toEqual([['first-index', 'Overview'], ['second-index', 'Overview']])
    expect(createApplicationCatalog([]).apps.size).toBe(0)
  })

  it('拒绝冲突的应用、服务、客户端以及跨应用路由', () => {
    const first = application('first')
    const second = application('second')
    for (const duplicate of [
      first,
      { ...second, service: first.service },
      { ...second, clientKey: first.clientKey },
      { ...second, manifest: { ...first.manifest, code: 'second' } },
    ]) expect(() => createApplicationCatalog([first, duplicate])).toThrow()
  })

  it('拒绝未知版本、无效标识和不存在的默认入口', () => {
    const app = application('sample')
    for (const patch of [{ schemaVersion: 2 }, { code: 'bad/path' }, { entryRoute: 'missing' }]) {
      expect(() => createApplicationCatalog([{ ...app, manifest: { ...app.manifest, ...patch } }])).toThrow()
    }
  })

  it('拒绝非法路由、空名称、非法权限和同一应用的重复授权点', () => {
    const app = application('sample')
    const menu = app.manifest.menus[0]!
    for (const patch of [
      { id: 'invalid/route' }, { name: '  ' }, { code: 'invalid/code' },
      { buttons: [{ code: menu.code, name: '同名权限' }] },
      { buttons: [...menu.buttons, ...menu.buttons] },
    ]) {
      const changed = { ...menu, ...patch }
      const manifest = { ...app.manifest, menus: [changed], entryRoute: changed.id }
      expect(() => createApplicationCatalog([{ ...app, manifest }])).toThrow()
    }
  })
})
