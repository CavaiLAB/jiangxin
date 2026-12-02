---
id: JX-PKG-026
title: Excalidraw 样板的不出网构建：界面打成不依赖 CDN 的单文件，字体由连接器提供
status: done
stage: MX
area: PKG
wave: 7
priority: P1
type: feature
owner: "claude"
estimate: 2d
depends: [JX-PKG-024]
refs:
  - examples/plugins/excalidraw/offline/README.md
  - examples/plugins/README.md
updated: 2026-12-02
---

## 背景

开源版 Excalidraw MCP 的界面运行时要从 esm.sh 取 React、Excalidraw 这些模块和样式、字体，断网时什么都起不来。在本仓库放一份对钉住的上游版本（v0.3.2）的小补丁和构建脚本，产物不进仓库：界面打成不加载任何外部地址的单文件，字体目录由连接器自己提供，界面资源只声明连接器自己的地址；不注册往 excalidraw.com 上传的工具。run-local.sh 加一段端到端检查，没有构建时报跳过。

## 验收

- [x] 对钉住的上游 v0.3.2 的补丁和构建脚本放在本仓库，产物不进仓库；补丁开头附上上游的 MIT 许可全文
- [x] 界面是单文件：六个模块和 Excalidraw 的样式打进去，没有会被加载的外部地址（构建和 run-local.sh 都查，原版的文件当反例）
- [x] 字体不打进界面文件：连接器在 `/fonts/` 下提供；界面资源只声明连接器对外的地址（环境变量给，没设时不声明）；宿主没放开或取不到字体时图照样画
- [x] 不注册 `export_to_excalidraw`，界面里的按钮也去掉
- [x] run-local.sh 的不出网那一段：允许名单为空、只放开连接器的地址两种都画得出来，浏览器往回环地址以外的请求是 0 条；没有构建时报跳过
- [x] 体积、计时（和原版对比）、中文手写体的分片是按需取还是一次全取，实测写进说明
- [x] 原来的全套照样通过；`pnpm run check`、三个工具的测试通过

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始：认领
- 2026-12-02 claude：合了样板分支的顶；run-local.sh 全部阶段（含不出网的那一段）通过，没有构建、构建不是当前补丁打的两种情况报跳过也核了；三个工具的单测、根上的 check 都过；更新日志的 PR 链接开 PR 以后补
- 2026-12-02 claude：开 PR #136
- 2026-12-02 claude：随 PR #136 合入
