import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../',import.meta.url))
const read = file => JSON.parse(readFileSync(join(root, file), 'utf8'))
const byId = (group, id, file) => {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('配置名无效')
  const doc = read(group + '/' + id + '/' + file + '.json')
  if (doc.id !== id || !Array.isArray(doc.plugins)) throw new Error('配置标识无效 ' + id)
  return doc
}
export function composeProfile(product, deployment, patch = {}) {
  if (!['standalone', 'cluster'].includes(deployment)) throw new Error('部署方式无效')
  const base = byId('bundles','platform-base','bundle')
  const setup = byId('bundles','auth-' + deployment,'bundle')
  const profile = byId('profiles',product,'profile')
  const required = new Set([...base.plugins,...setup.plugins])
  const enabled = new Set([...required,...profile.plugins])
  const installed = new Set([...enabled,...(setup.optional ?? []),...(profile.optional ?? [])])
  for (const id of installed) if (!/^jx\.[a-z][a-z0-9-]*$/.test(id)) throw new Error('插件标识无效')
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('启停补丁无效')
  for (const [id, active] of Object.entries(patch)) {
    if (!installed.has(id) || typeof active !== 'boolean') throw new Error('未装配的插件或非法状态 ' + id)
    if (!active && required.has(id)) throw new Error('必备插件不可停用 ' + id)
    if (active) enabled.add(id)
    else enabled.delete(id)
  }
  const bindings = []
  for (const id of enabled) {
    const path = 'plugins/' + id.slice(3) + '/.kun-plugin/plugin.json'
    if (!existsSync(join(root,path))) continue // 迁移时仍由原宿主提供的能力
    const plugin = read(path)
    if (plugin.id !== id) throw new Error('组件 ID 错位 ' + id)
    const backend = plugin['x-jiangxin'].backend
    if (backend.kind === 'binding') bindings.push({ id, component: backend.component, version: plugin.version })
  }
  return { product, deployment, configuration: setup.configuration, installed: [...installed], enabled: [...enabled], bindings }
}

// 前端导入表与发给身份服务的应用清单使用同一次选择。
export function selectedApps(env = process.env) {
  const profile = env.JX_PRODUCT && composeProfile(env.JX_PRODUCT, env.JX_DEPLOYMENT || 'standalone')
  const raw = env.VITE_JX_CONSOLE_APPS?.trim() || 'all'
  const apps = readdirSync(join(root,'platform/apps')).sort().filter(name =>
    existsSync(join(root,'platform/apps',name,'src/application.ts'))).map(name =>
      ({ name, code: read('platform/apps/' + name + '/application.json').code }))
  const selected = raw.split(',').map(v => v.trim())
  if (!profile && !['none','minimal','base','all','*'].includes(raw) && selected.some(x => !apps.some(a => a.code === x)))
    throw new Error('未知应用 ' + raw)
  return apps.filter(({name,code}) => profile ? profile.installed.includes('jx.'+name) :
    ['all','*'].includes(raw) || selected.includes(code))
}
export function profilePlugin() {
  return {
    name: 'jx-product-profile',
    enforce: 'pre',
    config() {
      if (!process.env.JX_PRODUCT) return
      const p = composeProfile(process.env.JX_PRODUCT,process.env.JX_DEPLOYMENT || 'standalone')
      return { define: { 'import.meta.env.VITE_JX_AUTH_BUNDLE': JSON.stringify(p.deployment) } }
    },
    transform(code, id) {
      if (!id.endsWith('/apps/console/admin/src/applications.ts')) return
      const imports = selectedApps().map(({name},i) =>
        'import app'+i+' from "../../../../platform/apps/'+name+'/src/application.ts"')
      return imports.join('\n')+'\n'+code.replace(/const entries = import\.meta\.glob[^\n]+/,
        'const entries: Record<string,NativeApplication> = {'+imports.map((_,i)=>'app'+i).join(',')+'}')
    },
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , product, deployment, patch] = process.argv
  console.log(JSON.stringify(composeProfile(product, deployment, patch ? JSON.parse(readFileSync(patch,'utf8')) : {}),null,2))
}
