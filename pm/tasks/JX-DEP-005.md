---
id: JX-DEP-005
title: 统一匠心网关标识与 Kun 接入契约
status: review
stage: MX
area: DEP
wave: 10
priority: P0
type: infra
owner: "cody"
estimate: 1d
depends: []
refs:
  - docs/glossary.md
updated: 2026-12-11
---

## 背景

对齐框架标识与匠心产品命名，并验证管理端、认证页、桌面和工作区的部署契约。

## 验收

- [ ] 管理端、认证页、桌面和开发宿主使用现行 OIDC、权限与配置标识。
- [ ] 契约从合入的 Kun 提交同步，产品构建与 CI 通过。

## 进度日志

- 2026-12-11 cody：创建任务
- 2026-12-11 cody：对齐 Kun 新组件、权限、配置与网关 OIDC 标识。
- 2026-12-11 cody：基于 Kun #240 合入后的主干提交同步契约并提交产品检查，等待部署验收记录。
