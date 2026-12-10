---
id: JX-SBX-011
title: 工作桌面银灰主题与 Google Chrome 公网浏览
status: done
stage: MX
area: SBX
wave: 7
priority: P1
type: feature
owner: "codex"
estimate: 1d
depends: [JX-SBX-010]
refs:
  - sandbox/desktop/README.md
updated: 2026-12-10
---

## 背景

调整工作桌面主题，并提供可访问公网的 Google Chrome 稳定版。

## 验收

- [x] 本机工作桌面显示银灰壁纸和紧凑任务栏
- [x] 普通用户可从面板打开 Google Chrome，并加载公网 HTTPS 网页
- [x] 工作桌面为 Chrome 提供用户命名空间配置，离线工具回归通过

## 进度日志

- 2026-12-10 codex：创建任务
- 2026-12-10 codex：开始桌面主题与 Chrome 公网连通性验证
- 2026-12-10 codex：本机验银灰主题、紧凑面板、官方 Chrome 公网页面与离线工具；图形初次启动显示原生条款
- 2026-12-10 codex：已合入 PR #191，银灰工作桌面、本机 HTTPS 与离线回归完成
