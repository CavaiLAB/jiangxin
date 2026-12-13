import { readFileSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import Ajv from 'ajv/dist/2020.js'

const schema = JSON.parse(readFileSync(new URL('./jiangxin.schema.json', import.meta.url)))
const validate = new Ajv({ strict: false, allErrors: true }).compile(schema)
export function validateExtension(value) {
  if (!validate(value)) throw new Error('x-jiangxin 无效 ' + JSON.stringify(validate.errors))
  return value
}

export function readPlugin(root, pkg) {
  const manifest = JSON.parse(readFileSync(join(root, '.kun-plugin/plugin.json')))
  const { entries } = validateExtension(manifest['x-jiangxin'])
  const name = pkg.name?.replace(/^@jx\//, '')
  if (!/^[a-z][a-z0-9-]*$/.test(name) || manifest.id !== 'jx.' + name || manifest.version !== pkg.version)
    throw new Error('插件 ID 或发布版本不一致 ' + root)
  for (const [role, path] of Object.entries(entries)) {
    const file = realpathSync(join(root, path))
    if (!file.startsWith(realpathSync(root) + sep + role + sep) || !statSync(file).isFile())
      throw new Error('入口越界 ' + path)
    if (role === 'server') continue
    const key = role === 'host' ? '.' : './' + role
    const target = role === 'host' ? './lib/index.js' : role === 'client' ? './lib/client.js' : path
    if (pkg.exports?.[key] !== target) throw new Error(name + ' 导出入口不匹配 ' + key)
  }
  const dsh = entries.client || entries.host
  const allowed = new Set(dsh
    ? [entries.client && 'lib/client.js', entries.client && 'lib/assets', entries.host && 'lib/index.js', 'cordis.patch.yml', 'locale']
    : ['account', 'admin', 'auth'].filter(key => entries[key]).map(key => 'dist/' + key))
  if (!Array.isArray(pkg.files) || pkg.files.some(path => typeof path !== 'string' || !allowed.has(path)) ||
      (entries.client && !pkg.files.includes('lib/client.js')) || (entries.host && !pkg.files.includes('lib/index.js')))
    throw new Error(name + ' 需使用与目标一致的 files 白名单')
  for (const [key, target] of Object.entries(pkg.exports ?? {})) {
    const role = key === '.' ? 'host' : key.slice(2)
    if (key === './types' && target === entries.shared) continue
    if (['./package.json','./cordis.patch.yml'].includes(key) && key === target) continue
    if (!Object.hasOwn(entries, role) || role === 'server') throw new Error(name + ' 未声明的导出 ' + key)
  }
  return entries
}
