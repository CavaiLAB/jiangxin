#!/usr/bin/env bash
# 构建不出网的 Excalidraw MCP：对着钉死的上游版本（v0.3.2）打上同目录的补丁，界面打成不依赖 CDN 的单文件，
# 字体目录复制到 dist/fonts，由连接器自己提供。说明见同目录的 README.md。
#
# 用法：examples/plugins/excalidraw/offline/build.sh
# 产物：仓库根下的 upstream/excalidraw-mcp-offline（upstream/ 不进仓库），每次整个重建：
#   dist/index.js        连接器（bun 打好的单文件，带着它的依赖，不再需要 node_modules）
#   dist/mcp-app.html    界面（单文件，不加载任何外部地址）
#   dist/fonts/          字体目录（从 @excalidraw/excalidraw 0.18.0 的包里复制）
#   dist/jx-offline.json 构建记录：钉住的上游提交、补丁的摘要、各部分的大小（run-local.sh 据此判断构建是不是最新的）
#
# 前提：按 examples/plugins/README.md 准备好上游检出（默认 upstream/excalidraw-mcp，依赖装好）。
# 这个脚本不联网：依赖复用那份检出的 node_modules（复制一份，原来的不动）。
#
# 可调的环境变量：
#   EXCALIDRAW_MCP_DIR       上游检出（默认 upstream/excalidraw-mcp）
#   EXCALIDRAW_OFFLINE_DIR   输出目录（默认 upstream/excalidraw-mcp-offline）
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../../../.." && pwd)"
src="${EXCALIDRAW_MCP_DIR:-$root/upstream/excalidraw-mcp}"
out="${EXCALIDRAW_OFFLINE_DIR:-$root/upstream/excalidraw-mcp-offline}"
pinned="a617657e56337bf195a27612b9d595e539e35c55"
patch_file="$here/excalidraw-mcp-v0.3.2.patch"

say() { printf 'offline-build: %s\n' "$*" >&2; }
die() { say "$*"; exit 2; }

# --- 前提 ---------------------------------------------------------------------------------------
git -C "$src" rev-parse --git-dir >/dev/null 2>&1 || die "找不到上游检出 ${src}（准备方法见 examples/plugins/README.md）"
git -C "$src" cat-file -e "${pinned}^{commit}" 2>/dev/null || die "上游检出里没有钉住的提交 ${pinned}"
[ -d "$src/node_modules/@excalidraw/excalidraw/dist/prod/fonts" ] || die "上游检出还没装依赖：(cd ${src} && npm install --ignore-scripts --no-audit --no-fund)"
case "$out" in
  "$root"|"$src"|/) die "输出目录不能是 ${out}" ;;
esac

# --- 检出钉住的版本、打补丁 ----------------------------------------------------------------------------
# 输出目录自己是一个 git 仓库（从上游检出克隆，对象用硬链接），补丁在它里面打，不会落到外层仓库。
rm -rf "$out"
git clone --quiet --local --no-checkout "$src" "$out"
git -C "$out" -c advice.detachedHead=false checkout --quiet --detach "$pinned"
git -C "$out" apply --check "$patch_file" || die "补丁打不上：${patch_file}"
git -C "$out" apply "$patch_file"
say "已打上补丁：$(git -C "$out" status --short | wc -l | tr -d ' ') 个文件有改动"

# --- 依赖：复制上游检出的 node_modules（macOS 上用写时复制，不占多少空间） ---------------------------------
if [ "$(uname -s)" = "Darwin" ]; then
  cp -cR "$src/node_modules" "$out/node_modules" 2>/dev/null || { rm -rf "$out/node_modules"; cp -R "$src/node_modules" "$out/node_modules"; }
else
  cp -R --reflink=auto "$src/node_modules" "$out/node_modules"
fi

# 构建要用 bun：用依赖里自带的平台二进制，挑本机能跑的那一个，不用全局安装。
bun_dir=""
for candidate in "$out"/node_modules/@oven/bun-*/bin/bun; do
  if [ -x "$candidate" ] && "$candidate" --version >/dev/null 2>&1; then
    bun_dir="$(dirname "$candidate")"
    break
  fi
done
[ -n "$bun_dir" ] || die "依赖里没有本机能跑的 bun（@oven/bun-<平台>）"

# --- 构建 -----------------------------------------------------------------------------------------
say "构建（tsc、vite、bun）"
(cd "$out" && PATH="$bun_dir:$PATH" npm run build --silent) >"$out/build.log" 2>&1 || {
  tail -n 30 "$out/build.log" >&2
  die "构建失败，完整日志：${out}/build.log"
}
cp -R "$out/node_modules/@excalidraw/excalidraw/dist/prod/fonts" "$out/dist/fonts"

# --- 检查界面文件、写构建记录 ---------------------------------------------------------------------------
node "$here/check-artifact.mjs" "$out/dist/mcp-app.html" >&2 || die "界面文件里还有会被加载的外部地址（见上面）"
node - "$out" "$patch_file" "$pinned" <<'NODE'
const { createHash } = require('node:crypto')
const { readdirSync, readFileSync, statSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { gzipSync } = require('node:zlib')
const [out, patchFile, pinned] = process.argv.slice(2)
const dist = join(out, 'dist')
const view = readFileSync(join(dist, 'mcp-app.html'))
const fonts = { files: 0, bytes: 0, families: {} }
const walk = (dir, family) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name)
    if (entry.isDirectory()) { walk(file, family ?? entry.name); continue }
    const size = statSync(file).size
    fonts.files += 1
    fonts.bytes += size
    const key = family ?? '.'
    fonts.families[key] = fonts.families[key] ?? { files: 0, bytes: 0 }
    fonts.families[key].files += 1
    fonts.families[key].bytes += size
  }
}
walk(join(dist, 'fonts'))
const record = {
  upstream: { repository: 'https://github.com/excalidraw/excalidraw-mcp', version: '0.3.2', commit: pinned },
  patchSha256: createHash('sha256').update(readFileSync(patchFile)).digest('hex'),
  builtAt: new Date().toISOString(),
  view: { bytes: view.length, gzipBytes: gzipSync(view, { level: 9 }).length },
  server: { bytes: statSync(join(dist, 'index.js')).size },
  fonts,
}
writeFileSync(join(dist, 'jx-offline.json'), `${JSON.stringify(record, null, 2)}\n`)
const mb = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`
console.error(`offline-build: 界面 ${mb(record.view.bytes)}（gzip ${mb(record.view.gzipBytes)}），连接器 ${mb(record.server.bytes)}，字体 ${record.fonts.files} 个文件 ${mb(record.fonts.bytes)}`)
NODE
say "完成：${out}/dist（起连接器：PORT=3001 EXCALIDRAW_PUBLIC_URL=http://127.0.0.1:3001 node ${out}/dist/index.js）"
