#!/usr/bin/env bash
# publish.sh 的自测：在临时目录里用一个假的远端仓库跑，不碰真实的远端。
set -euo pipefail

publish="$(cd "$(dirname "$0")" && pwd)/publish.sh"
checker="$(dirname "$publish")/site-output.ts"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.invalid
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

fail() { echo "✖ $1" >&2; exit 1; }
pass() { echo "✔ $1"; }

git init -q --bare -b main "$tmp/remote.git"
git clone -q "$tmp/remote.git" "$tmp/clone" 2>/dev/null
cd "$tmp/clone"
echo init > README.md
git add . && git commit -q -m init && git push -q origin main

remote() { git --git-dir="$tmp/remote.git" "$@"; }
out="$tmp/out"
mkdir "$out"

# 产物目录里没有 index.html：拒绝
if bash "$publish" "$out" >/dev/null 2>&1; then fail "没有 index.html 也发布了"; fi
pass "产物目录里没有 index.html 时拒绝"

# 第一次发布：分支还不存在
echo home > "$out/index.html"
echo overview > "$out/overview.html"
echo governance > "$out/14-governance.html"
mkdir -p "$out/plugins"
echo plugins > "$out/plugins/index.html"
echo old > "$out/old.html"
mkdir -p "$out/frameworks/kun"
echo old > "$out/frameworks/kun/index.html"
node "$checker" docs "$out" --stamp >/dev/null
bash "$publish" "$out" >/dev/null
[[ "$(remote rev-list --count docs-site)" == 1 ]] || fail "docs-site 应当只有一个提交"
[[ "$(remote show docs-site:index.html)" == home ]] || fail "首页内容不对"
remote cat-file -e docs-site:frameworks/kun/index.html || fail "子目录里的页面没有发布出去"
info="$(remote show docs-site:build-info.json)"
[[ "$info" == *"\"commit\":\"$(git rev-parse HEAD)\""* ]] || fail "build-info.json 里的提交不对：$info"
node -e '
  const info = JSON.parse(process.argv[1]);
  if (Object.keys(info).join() !== "commit,publishedAt" || Number.isNaN(Date.parse(info.publishedAt))) process.exit(1);
' "$info" || fail "build-info.json 应当只有 commit 与 publishedAt：$info"
[[ -z "$(git status --porcelain)" ]] || fail "发布动了工作区"
pass "第一次发布：建出只有一个提交的 docs-site，带 build-info.json，不动工作区"

# 再次发布：整体替换，仍然只有一个提交
echo change >> README.md
git add . && git commit -q -m second && git push -q origin main
rm -r "$out/old.html" "$out/frameworks"
echo home2 > "$out/index.html"
node "$checker" docs "$out" --stamp >/dev/null
bash "$publish" "$out" >/dev/null
[[ "$(remote rev-list --count docs-site)" == 1 ]] || fail "再次发布后 docs-site 应当仍然只有一个提交"
[[ "$(remote show docs-site:index.html)" == home2 ]] || fail "再次发布后首页没有更新"
if remote cat-file -e docs-site:old.html 2>/dev/null; then fail "上一次的文件还留在分支上"; fi
if remote cat-file -e docs-site:frameworks 2>/dev/null; then fail "上一次的目录还留在分支上"; fi
pass "再次发布：整体替换，上一次有、这次没有的文件与目录不留，分支仍然只有一个提交"

before="$(remote rev-parse docs-site)"

# 官网不能进入 docs-site；目标标记不符时也拒绝。
public="$tmp/public"
mkdir "$public"
for file in index.html plugins.html guide.html download.html 404.html; do echo public > "$public/$file"; done
node "$checker" website "$public" --stamp >/dev/null
if bash "$publish" "$public" >/dev/null 2>&1; then fail "官网 artifact 被推入开发文档分支"; fi
cp "$out/site-target.json" "$tmp/docs-marker.json"
cp "$public/site-target.json" "$out/site-target.json"
if bash "$publish" "$out" >/dev/null 2>&1; then fail "产物标记不符也发布了"; fi
cp "$tmp/docs-marker.json" "$out/site-target.json"
[[ "$(remote rev-parse docs-site)" == "$before" ]] || fail "错误 artifact 修改了开发文档分支"
pass "官网 artifact 或标记错误时拒绝发布到开发文档分支"

# 工作区有没提交的改动：拒绝
echo dirty > dirty.txt
if bash "$publish" "$out" >/dev/null 2>&1; then fail "工作区不干净也发布了"; fi
rm dirty.txt
[[ "$(remote rev-parse docs-site)" == "$before" ]] || fail "被拒绝的发布改了 docs-site"
pass "工作区有没提交的改动时拒绝"

# 模拟 Actions 在构建开始时浅检出。构建期间只有产品代码合入，产物仍然可以发布。
git clone -q --depth=1 --single-branch --branch main "file://$tmp/remote.git" "$tmp/build"
source_sha="$(git -C "$tmp/build" rev-parse HEAD)"
git clone -q "$tmp/remote.git" "$tmp/other"
mkdir -p "$tmp/other/apps"
echo change > "$tmp/other/apps/product.txt"
git -C "$tmp/other" add apps
git -C "$tmp/other" commit -q -m product
git -C "$tmp/other" push -q origin main

mkdir -p "$tmp/build/website"
cd "$tmp/build/website"
bash "$publish" "$out" >/dev/null || fail "主干只更新产品代码时仍应发布"
[[ "$(remote show docs-site:build-info.json)" == *"\"commit\":\"$source_sha\""* ]] || fail "构建记录应保留实际源提交"
before="$(remote rev-parse docs-site)"
pass "构建期间主干只更新产品代码时，从浅检出发布并记录实际的源提交"

# 每一项站点输入都能单独拦住旧产物。在其他路径恢复后再测试下一项。
for input in README.md docs/guide.md website/styles/site.css .github/workflows/docs-site.yml; do
  mkdir -p "$(dirname "$tmp/other/$input")"
  echo change >> "$tmp/other/$input"
  git -C "$tmp/other" add "$input"
  git -C "$tmp/other" commit -q -m "change $input"
  git -C "$tmp/other" push -q origin main
  if bash "$publish" "$out" >/dev/null 2>&1; then fail "主干的 $input 已更新却仍发布了旧产物"; fi
  git -C "$tmp/other" revert --no-edit HEAD >/dev/null
done
git -C "$tmp/other" push -q origin main
pass "主干的首页、文档、站点项目或发布工作流变化时分别拒绝旧产物"

git commit -q --allow-empty -m divergent
node "$checker" docs "$out" --stamp >/dev/null
if bash "$publish" "$out" >/dev/null 2>&1; then fail "发布了主干历史以外的提交"; fi
[[ "$(remote rev-parse docs-site)" == "$before" ]] || fail "被拒绝的发布改了 docs-site"
pass "站点输入相同时仍拒绝主干历史以外的提交"

echo "publish.sh 自测通过"
