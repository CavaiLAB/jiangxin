import { cp, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const preview = process.argv.length === 3 && process.argv[2] === '--preview'
if (!preview && process.argv.length > 2) throw new Error('可选参数为 --preview')
const appId = preview ? 'touristappid' : process.env.JX_WECHAT_APP_ID ?? ''
const source = process.env.JX_IDENTITY_ORIGIN ?? ''
let identityOrigin = null
if (!preview) {
  if (!/^wx[a-zA-Z0-9]{16}$/.test(appId)) throw new Error('请设置 JX_WECHAT_APP_ID 为本小程序的 AppID')
  let origin
  try { origin = new URL(source) } catch { throw new Error('请设置 JX_IDENTITY_ORIGIN 为身份服务的 HTTPS 源站') }
  if (origin.protocol !== 'https:' || origin.origin !== source.replace(/\/$/, '')) {
    throw new Error('身份服务必须是固定 HTTPS 源站，不含账号、路径、查询参数或片段')
  }
  identityOrigin = origin.origin
}
const dest = new URL('./dist/', import.meta.url)
await mkdir(dest, { recursive: true })
await cp(new URL('./miniprogram/', import.meta.url), new URL('miniprogram/', dest), { recursive: true })
await cp(new URL('../../../../plugins/brand-theme/src/client/assets/mark-192.png', import.meta.url), new URL('miniprogram/mark.png', dest))
await writeFile(new URL('miniprogram/config.js', dest), 'module.exports = { identityOrigin: ' + JSON.stringify(identityOrigin) + ' }\n')
await writeFile(new URL('project.config.json', dest), JSON.stringify({
  appid: appId, compileType: 'miniprogram', projectname: 'jiangxin-signin', miniprogramRoot: 'miniprogram/',
  setting: { urlCheck: true, es6: true, minified: true }
}, null, 2) + '\n')
console.log('微信开发者工具项目已生成：' + fileURLToPath(dest))
