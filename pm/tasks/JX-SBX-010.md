---
id: JX-SBX-010
title: jx-sandbox 首版工作桌面、办公与开发工具
status: done
stage: MX
area: SBX
wave: 7
priority: P1
type: feature
owner: "codex"
estimate: 3d
depends: [JX-SBX-002]
refs:
  - sandbox/desktop/README.md
updated: 2026-12-10
---

## 背景

将本机 XFCE 底座扩展成可供人和 Agent 操作的首版工作桌面。

## 验收

- [x] 首版工作桌面的分组菜单、常用应用入口和任务栏在本机 Docker 可用
- [x] 网页只看、接管、交还、原始大小与全屏可用
- [x] 办公、文档、媒体和开发工具在断网容器内通过检查，安装来源与用法有说明

## 进度日志

- 2026-12-10 codex：创建任务
- 2026-12-10 codex：开始首版工作桌面与应用验收
- 2026-12-10 codex：首版镜像与网页已在本机 Docker 核对，断网办公和工具链冒烟通过，提交评审
- 2026-12-10 codex：已合入 PR #189，首版工作桌面与断网验收完成
