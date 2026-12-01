---
id: JX-QA-008
title: 依赖的漏洞审计
status: todo
stage: MX
area: QA
wave: 10
priority: P2
type: infra
owner: ""
estimate: 1d
depends: []
refs:
  - docs/12-standards.md#4
  - docs/12-standards.md#3.4
updated: 2026-12-02
---

## 背景

遵循的标准第 4 节：匠心的依赖没有漏洞审计，Kun 有；排在先补的四项之后。

## 验收

- [ ] CI 对 pnpm、npm 与 NuGet 的依赖做漏洞审计，命中的按定好的门槛失败或报出来
- [ ] 遵循的标准第 3.4、4 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
