---
id: JX-PKG-008
title: 组件目录：从 @jx/ui-kit 生成组件清单，人看站点，Agent 读同一份
status: todo
stage: MX
area: PKG
wave: 1
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/11-development.md#10.2
  - packages/ui-kit/README.md
updated: 2026-12-02
---

## 背景

先做哪几样已定：先给文档站开给大模型的入口，把登录页写成第一个可运行的示例，再做组件目录，然后做只读的 MCP 服务与 `jx` 命令行（在平台上做开发第 10.2 节）。组件目录建议从 `@jx/ui-kit` 生成：名字、用途、属性、例子、对应设计规范的哪一节；生成应用要的「给 Agent 看的组件目录」用同一份，是提议。

## 验收

- [ ] 从 `@jx/ui-kit` 生成一份组件清单的数据文件，内容和组件实际的属性对得上
- [ ] 文档站有一页展示它
- [ ] 在平台上做开发第 10 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
