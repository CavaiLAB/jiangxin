---
id: JX-DOCS-007
title: jx 命令行：本机起工作区与假模型，查组件，核对 DSH 版本与补丁
status: todo
stage: MX
area: DOCS
wave: 1
priority: P1
type: feature
owner: ""
estimate: 5d
depends: [JX-PKG-008]
refs:
  - docs/11-development.md#10.2
updated: 2026-12-02
---

## 背景

先做哪几样里的最后一样是只读的 MCP 服务与 `jx` 命令行（在平台上做开发第 10.2 节）。命令行的建议是：在本机起工作区与假模型，照样板新建各类插件，查组件，取 `design.md`，查 DSH 版本与补丁是否对得上；放 `tools/` 下单独一个目录，和 MCP 服务同一个包。这些都是提议，照样板新建插件与取 `design.md` 两样要等插件样板与 `design.md` 有了着落。

## 验收

- [ ] `jx` 命令能在本机起工作区与假模型，能查组件目录，能核对 DSH 版本与补丁
- [ ] 放在哪个目录、和 MCP 服务是不是同一个包，照整理者的定法
- [ ] 在平台上做开发第 10.1 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
