// 只给 vendor-packages.sh 里的 `pnpm pack` 用的 pnpmfile（用 --pnpmfile 传入，不放仓库根，
// 不影响 pnpm install，也不进 pnpm-lock.yaml 的校验值）。
//
// pnpm 打包时把依赖表里的 `workspace:`、`catalog:` 改写成版本号，改写是并行的，结果对象按「谁先
// 改写完」插键：`catalog:` 当场就能定，`workspace:` 要去读依赖包的 package.json，于是这几项被挪到
// 表尾，彼此的先后还看文件读取谁先完成，两次打包可能不一样。这里在封包前把各依赖表的键摆回源码
// package.json 里的顺序，只动顺序，不动键和值。
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']

function beforePacking(pkg, dir) {
  const source = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  for (const field of FIELDS) {
    const deps = pkg[field]
    if (deps == null || typeof deps !== 'object') continue
    const order = Object.keys(source[field] ?? {})
    const keys = Object.keys(deps)
    // 源码里没有的键（理论上不会出现）按名字排在后面，保证顺序仍然固定。
    const extra = keys.filter((key) => !order.includes(key)).sort()
    const sorted = {}
    for (const key of [...order.filter((key) => key in deps), ...extra]) sorted[key] = deps[key]
    pkg[field] = sorted
  }
  if (fs.existsSync(path.join(dir, '.kun-plugin/plugin.json'))) {
    const keys = ['.', './client', './package.json', './cordis.patch.yml']
    pkg.exports = Object.fromEntries(Object.entries(pkg.exports).filter(([key]) => keys.includes(key)))
  }
  return pkg
}

module.exports = { hooks: { beforePacking } }
