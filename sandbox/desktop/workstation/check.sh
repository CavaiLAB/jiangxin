#!/usr/bin/env bash
# 在断网的 workstation 镜像内以普通用户运行。
set -euo pipefail

for tool in bash curl wget google-chrome-stable thunar xfce4-terminal plank picom \
  libreoffice jx-office pdfinfo pdftotext pdftoppm pdfunite \
  git gh gcc cc make go rustc cargo node npm npx corepack pnpm pnpx bun bunx \
  python3 pip uv uvx markitdown magika ffmpeg ffprobe ffplay pactl paplay parec \
  psql pg_dump pg_restore jq rg tmux file zip unzip; do
    command -v "$tool"
done

for entry in google-chrome thunar xfce4-terminal libreoffice-startcenter \
  libreoffice-writer libreoffice-calc libreoffice-impress libreoffice-draw; do
    test -r "/usr/share/applications/${entry}.desktop"
done

for language in zh_CN.utf8 en_US.utf8; do
    locale -a | grep -Fxq "$language"
done
for domain in xfce4-panel xfce4-terminal thunar; do
    test -r "/usr/share/locale/zh_CN/LC_MESSAGES/${domain}.mo" ||
        test -r "/usr/share/locale-langpack/zh_CN/LC_MESSAGES/${domain}.mo"
done
test "$(dpkg-query -W -f='${db:Status-Status}' libreoffice-l10n-zh-cn)" = installed
test -r /opt/google/chrome/locales/zh-CN.pak

python3 - <<'PY'
import importlib
for package in (
    "bs4", "docx", "fontTools", "lxml", "magika", "mammoth", "markdownify",
    "markitdown", "numpy", "onnxruntime", "openpyxl", "pandas", "PIL", "pptx",
    "redis", "sqlite3", "xlsxwriter",
):
    importlib.import_module(package)
PY

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
js_sample='console.log("jx-sandbox")'
test "$(node -e "$js_sample")" = jx-sandbox
test "$(bun -e "$js_sample")" = jx-sandbox
npm --version
corepack --version
pnpm --version
uv --version

cat > hello.c <<'C'
#include <stdio.h>
int main(void) { puts("jx-sandbox"); }
C
gcc hello.c -o hello-c
test "$(./hello-c)" = jx-sandbox
cat > hello.go <<'GO'
package main
import "fmt"
func main() { fmt.Println("jx-sandbox") }
GO
go build -o hello-go hello.go
test "$(./hello-go)" = jx-sandbox
printf '%s\n' 'fn main() { println!("jx-sandbox"); }' > hello.rs
rustc hello.rs -o hello-rs
test "$(./hello-rs)" = jx-sandbox
ffmpeg -v error -f lavfi -i color=c=blue:s=64x64 -frames:v 1 -f null -

for kind in xlsx docx pptx; do
    jx-office generate "$kind" "sample.${kind}"
    jx-office export "sample.${kind}" "sample-${kind}.pdf"
    jx-office inspect "sample-${kind}.pdf" > "sample-${kind}.txt"
    rg -q '^pages: 1$' "sample-${kind}.txt"
done
rg -q '42' sample-xlsx.txt
rg -q '生产交接记录' sample-docx.txt
rg -q '生产进度简报' sample-pptx.txt
test "$(magika --format '%l' sample.docx)" = docx
markitdown sample.docx | rg -q '生产交接记录'
echo '工作桌面命令与离线样例通过'
