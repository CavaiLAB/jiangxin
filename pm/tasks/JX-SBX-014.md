---
id: JX-SBX-014
title: 在 K3s 的 CubeSandbox 注册 Jx-sandbox 工作桌面模板
status: done
stage: MX
area: SBX
wave: 7
priority: P1
type: infra
owner: "codex"
estimate: 1d
depends: [JX-SBX-013]
refs:
  - sandbox/desktop/README.md
updated: 2026-12-10
---

## 背景

在 K3s 现有的 CubeSandbox 中注册首版工作桌面模板。镜像随附简体中文桌面、Google Chrome、办公和开发工具以及可退出全屏的验证页。

## 验收

- [x] CubeSandbox 的 `jx-sandbox` 模板达到可创建实例的状态，独立于现有模板。
- [x] 通过私有入口打开实际桌面，验证「仅查看」、退出全屏和接管后的远程键盘操作。
- [x] 确认实际实例中的 Google Chrome 可打开公网 HTTPS 页面。

## 进度日志

- 2026-12-10 codex：创建任务
- 2026-12-10 codex：核对 K3s 中的 CubeSandbox 与镜像导入方式
- 2026-12-10 codex：镜像和私有代理通过本机测试，正在 K3s 中构建模板
- 2026-12-10 codex：部署代码已合入 #197。K3s 所用的 CubeSandbox 已注册模板，实际实例通过私有接入、退出全屏、键盘和 Chrome 公网访问验收。
