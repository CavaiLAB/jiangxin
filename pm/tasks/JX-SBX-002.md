---
id: JX-SBX-002
title: jx-sandbox 的可选办公目标：可编辑的表格、文档、演示与 PDF 导出
status: done
stage: MX
area: SBX
wave: 7
priority: P2
type: feature
owner: ""
estimate: 3d
depends: [JX-SBX-001]
refs:
  - sandbox/desktop/README.md
  - sandbox/desktop/samples/office/software.md
updated: 2026-12-02
---

## 背景

在桌面底座上加一个可选的 `office` 构建目标：桌面上能编辑 XLSX、DOCX、PPTX，导出 PDF 并读回页数与正文；缺省的构建目标仍是桌面底座（jx-sandbox 说明里的「办公与 PDF」）。办公软件要不要进缺省的桌面还没有定，写在那份说明里。补登，方便以后追溯。

## 验收

- [x] `office` 构建目标能构建与启动，`jx-office` 能生成三种可编辑的样例、导出 PDF、读回页数与正文
- [x] 断网的桌面上能走完整个人机流程（离线的 Compose 配置）
- [x] 新增软件的版本、来源与许可逐项列出

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #117 合入；完成
