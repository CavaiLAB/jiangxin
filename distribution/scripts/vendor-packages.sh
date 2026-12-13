#!/usr/bin/env bash
# 把仓库里的插件包打成 tarball 放进 vendor/，装进发行目录，再把各包自带的补丁抄进 patches/。
#
# 为什么用 tarball：发行目录里的插件包必须是 node_modules 里的真实目录。`file:` 指向目录的依赖
# 装出来是符号链接，包里对 DSH 模块的引用会按真实路径往上找，解析失败（实测）。
#
# 为什么把补丁抄进 patches/：发行目录的补丁一律叠在命令行那一层（--patch），用户在界面上关不掉、
# 改不动；Web 端的启动器和桌面壳都只认 patches/*.yml，不用各自再学一遍「去包里找补丁」。
# 抄过来的文件开头写着从哪个包、哪个版本生成，不要手改；要改就改包里的 cordis.patch.yml 再跑一次。
#
# 抄的时候把插件行的 `name: '@jx/…'`（包名）改成相对补丁文件的入口文件路径
# （`name: '../node_modules/@jx/…/lib/index.js'`）。原因（实测）：按包名写的插件行，DSH 从
# `$DSH_HOME/profiles/<名>/` 往上找包，不从 DSH 的安装目录找；状态目录不在发行目录里面时
# （桌面壳、容器、正式部署都是这样）就报 ERR_MODULE_NOT_FOUND，插件不加载，界面露出 DSH 的品牌。
# 补丁里的相对路径按补丁文件所在的位置解析（DSH 文档 docs/user/develop/basic/publish.md），
# 不受状态目录影响。不能写成包目录：DSH 按 ES 模块导入，目录导入会报 ERR_UNSUPPORTED_DIR_IMPORT。
#
# 为什么打包时要挂 pack-hooks.cjs：同一份源码直接 `pnpm pack` 两次，tarball 偶尔不逐字节相同（实测
# 约十分之一），锁文件里的校验值跟着变。只差包内 package.json 里 `workspace:` 依赖的先后：pnpm 并行
# 改写依赖表、按谁先改写完插键，`workspace:` 项要读文件，先后看读取快慢。钩子在封包前把顺序摆回源码。
#
# 用法：distribution/scripts/vendor-packages.sh
#   改了 packages/ 下的插件包以后跑一次。需要 pnpm（构建插件包）和 npm（发行目录用 npm 装）。
#   会联网：npm 要按锁文件核对依赖。
set -euo pipefail

dist="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
root="$(cd "$dist/.." && pwd)"
vendor="$dist/vendor"

# 包名 | 源码目录 | 抄进 patches/ 的文件名（数字决定叠加顺序）| 说明（写进生成的补丁开头）
packages=(
  "@jx/brand-theme|plugins/brand-theme|70-jx-brand-theme.yml|品牌包：名称、标志、主题色、界面文案。"
  "@jx/desktop-account|plugins/desktop-account|76-jx-desktop-account.yml|客户端的账号行：侧栏底部显示登录的人和工作空间、退出登录。只在匠心客户端里显示，Web 端不注册任何东西。"
  "@jx/user-profile|plugins/user-profile|77-jx-user-profile.yml|个人资料面板：展示累计 Token、峰值、最长任务用时、连续天数、全年活动热力图、精选作品、平台额度档位、积分历史与推理/技能洞察。"
  "@jx/context-insights|plugins/context-insights|78-jx-context-insights.yml|上下文洞察面板：结合并零外连净化自 bowenliang123/dsh-context，提供全局用量大盘、单会话上下文组成与水位时间线及父子会话编队树。"
  "@jx/telemetry-reporter|plugins/telemetry-reporter|79-jx-telemetry-reporter.yml|会话遥测与用量归因上报：基于宿主会话生命周期与脱敏瀑布流，零公网外联向企业平台模型服务网关上报脱敏会话轨迹与插件/技能归因指标。"
  "@jx/connections|plugins/connections|81-jx-connections.yml|我的连接：工作区侧栏显示当前成员的连接数量。"
  "@jx/enterprise-workbench|plugins/enterprise-workbench|80-sample-jx-enterprise-workbench.yml|样板插件：演示企业插件怎么做，台账数据是假的。正式发行前删掉这个文件，并从 package.json 里去掉 @jx/enterprise-workbench。"
)

# 1. 检查并构建。ui-kit 是源码库，plugin-build 是插件构建脚本（jx-dsh-plugin-build）。
echo "vendor: 检查 @jx/ui-kit 与 @jx/plugin-build" >&2
(cd "$root/packages/ui-kit" && pnpm run --silent typecheck && pnpm run --silent test >/dev/null)
(cd "$root/packages/plugin-build" && pnpm run --silent test >/dev/null)
for entry in "${packages[@]}"; do
  IFS='|' read -r name dir _ _ <<<"$entry"
  echo "vendor: 类型检查、单测、构建 $name" >&2
  (cd "$root/$dir" && pnpm run --silent typecheck && pnpm run --silent test >/dev/null && if [[ -f .kun-plugin/plugin.json ]]; then pnpm run --silent build:dsh; else pnpm run --silent build; fi)
done

# 2. 打成 tarball。pack-hooks.cjs 把包内 package.json 的依赖表摆回源码顺序（原因见开头）；
#    pnpm 11 的 pack 不收 --pnpmfile，只能经环境变量传。打完核对一遍，钩子没生效就停下。
rm -rf "$vendor"
mkdir -p "$vendor"
for entry in "${packages[@]}"; do
  IFS='|' read -r name dir _ _ <<<"$entry"
  (cd "$root/$dir" && pnpm_config_pnpmfile="$dist/scripts/pack-hooks.cjs" pnpm pack --pack-destination "$vendor" >/dev/null)
done
node - "$dist" "${packages[@]}" <<'NODE'
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const [dist, ...entries] = process.argv.slice(2)
for (const entry of entries) {
  const [name, dir] = entry.split('|')
  const source = JSON.parse(fs.readFileSync(path.join(dist, '..', dir, 'package.json'), 'utf8'))
  const file = path.join(dist, 'vendor', `${name.replace(/^@/, '').replace('/', '-')}-${source.version}.tgz`)
  const packed = JSON.parse(execFileSync('tar', ['-xzOf', file, 'package/package.json'], { encoding: 'utf8' }))
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    const want = Object.keys(source[field] ?? {}).join(' ')
    const got = Object.keys(packed[field] ?? {}).join(' ')
    if (want !== got) throw new Error(`${name} 包内 ${field} 的顺序和源码不一致，pack-hooks.cjs 可能没有生效\n源码：${want}\n包内：${got}`)
  }
}
NODE

# 3. 改 package.json 的依赖，指向 vendor/ 里的 tarball。版本写在文件名里。
node - "$dist" "${packages[@]}" <<'NODE'
const fs = require('node:fs')
const path = require('node:path')
const [dist, ...entries] = process.argv.slice(2)
const manifestPath = path.join(dist, 'package.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const tarballs = fs.readdirSync(path.join(dist, 'vendor')).filter((f) => f.endsWith('.tgz'))
for (const entry of entries) {
  const [name, dir] = entry.split('|')
  const version = JSON.parse(fs.readFileSync(path.join(dist, '..', dir, 'package.json'), 'utf8')).version
  const file = `${name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`
  if (!tarballs.includes(file)) throw new Error(`vendor/ 里没有 ${file}（有：${tarballs.join('、')}）`)
  manifest.dependencies[name] = `file:vendor/${file}`
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
NODE

# 4. 装。tarball 内容变了而版本号没变时，npm 认为已经装好，既不重装，也不改锁文件里的完整性校验值
#    （实测：只打一行 up to date），之后 npm ci 就会因为校验值对不上而失败。所以先把这几个包从
#    node_modules 和锁文件里拿掉，让 npm 按新的 tarball 重新装、重新算校验值。
node - "$dist" "${packages[@]}" <<'NODE'
const fs = require('node:fs')
const path = require('node:path')
const [dist, ...entries] = process.argv.slice(2)
const lockPath = path.join(dist, 'package-lock.json')
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'))
for (const entry of entries) {
  const name = entry.split('|')[0]
  for (const key of Object.keys(lock.packages)) {
    if (key === `node_modules/${name}` || key.startsWith(`node_modules/${name}/`)) delete lock.packages[key]
  }
  fs.rmSync(path.join(dist, 'node_modules', name), { recursive: true, force: true })
}
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n')
NODE
(cd "$dist" && npm install --ignore-scripts --no-audit --no-fund)

# 5. 核对装出来的是真实目录、版本对得上，再把补丁抄进 patches/。
for entry in "${packages[@]}"; do
  IFS='|' read -r name dir patch_name note <<<"$entry"
  installed="$dist/node_modules/$name"
  if [ -L "$installed" ] || [ ! -f "$installed/package.json" ]; then
    echo "vendor: $name 没有作为真实目录装进 node_modules" >&2
    exit 1
  fi
  version="$(node -p "require('$installed/package.json').version")"
  main="$(node -p "require('$installed/package.json').main")"
  patch_src="$installed/$(node -p "require('$installed/package.json').dsh.bundle.patch")"
  entry="../node_modules/$name/${main#./}"
  if ! grep -q "name: '$name'" "$patch_src"; then
    echo "vendor: $patch_src 里找不到 name: '$name'，没法改成路径写法" >&2
    exit 1
  fi
  {
    echo "# 由 distribution/scripts/vendor-packages.sh 从 $name@$version 的补丁生成，不要手改。"
    echo "# 要改就改 $dir/cordis.patch.yml，再跑一次脚本。"
    echo "# $note"
    echo "# 和包里原件的唯一区别：插件行的 name 从包名 '$name' 改成了相对本文件的入口路径，"
    echo "# 这样不管状态目录（DSH_HOME）放在哪里都找得到包（原因见 scripts/vendor-packages.sh 开头）。"
    echo "#"
    sed "s#name: '$name'#name: '$entry'#" "$patch_src"
  } >"$dist/patches/$patch_name"
  if [ ! -f "$dist/patches/$entry" ]; then
    echo "vendor: 改写后的路径不存在：patches/$entry" >&2
    exit 1
  fi
  echo "vendor: $name@$version → vendor/、patches/$patch_name" >&2
done
