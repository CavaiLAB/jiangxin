---
id: JX-SBX-015
title: 将 CubeSandbox 工作桌面接入 DSH 右栏
status: done
stage: MX
area: SBX
wave: 7
priority: P1
type: feature
owner: "codex"
estimate: 0.5d
depends: [JX-SBX-014]
refs:
  - sandbox/desktop/README.md
updated: 2026-12-10
---

## 背景

把已部署的 CubeSandbox 工作桌面接入已安装的 DSH 桌面插件。为新桌面提供独立标签页，复用现有沙箱实例及私有接管连接。

## 验收

- [x] 通过 DSH 桌面右栏打开集群实例，确认真实的桌面画面能显示。
- [x] 在 DSH 里验证全屏退出及接管和交还，并把沙箱页面留给操作者。

## 进度日志

- 2026-12-10 codex：创建任务
- 2026-12-10 codex：确认现有桌面插件和 DSH 嵌入来源，复用运行中的 CubeSandbox 实例
- 2026-12-10 codex：DSH 实测在 Jx-sandbox 标签页显示集群桌面，进入和退出全屏以及接管和交还均通过
- 2026-12-10 codex：专用接入代理已合入 #200，已在 DSH 打开并验证 K3s 工作桌面
