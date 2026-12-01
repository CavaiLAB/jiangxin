---
id: JX-DOCS-008
title: 只读的 MCP 服务：查匠心的组件、设计规范与示例
status: todo
stage: MX
area: DOCS
wave: 1
priority: P2
type: feature
owner: ""
estimate: 3d
depends: [JX-DOCS-007]
refs:
  - docs/11-development.md#10.2
updated: 2026-12-02
---

## 背景

两个仓库都没有给开发者和 Agent 用的 MCP 服务（在平台上做开发第 10.1 节）。建议做一个只读的 MCP 服务，给编码代理和 Agent 查匠心的组件、设计规范、插件样板和示例，Kun 的接口与示例由 Kun 的那一半出，两边互相指向，这是提议（第 10.2 节）。

## 验收

- [ ] MCP 服务能查组件目录、设计规范与示例，只读
- [ ] 指向 Kun 那一半的入口
- [ ] 在平台上做开发第 10.1 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
