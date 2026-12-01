---
id: JX-SBX-004
title: 托管实例的 CubeSandbox 模板：从发行目录装出，以加固过的配置为基线
status: todo
stage: MX
area: SBX
wave: 7
priority: P1
type: infra
owner: ""
estimate: 3d
depends: [JX-SBX-003]
refs:
  - docs/03-product.md#1
  - docs/10-dsh-upgrade.md#7.2
  - apps/web/managed/Dockerfile
updated: 2026-12-02
---

## 背景

托管实例以加固过的配置为基线，每次升级 DSH 重新验证（产品形态第 1 节）；一个镜像对应一个产品版本、从发行目录装出来是提议（DSH 更新之后做什么第 7.2 节）。现在过渡实现的实例镜像在 `apps/web/managed/`。

## 验收

- [ ] CubeSandbox 的模板从发行目录装出，带加固过的配置
- [ ] 每次升级 DSH 有一步重新验证这份基线，写进 DSH 更新之后做什么
- [ ] 模板放在仓库里，说明写清怎么构建与验收

## 进度日志

- 2026-12-02 claude：创建任务
