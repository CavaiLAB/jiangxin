---
id: JX-DIST-002
title: 设置锁定验证改成自动判对错并进 CI
status: done
stage: MX
area: DIST
wave: 7
priority: P1
type: test
owner: "claude"
estimate: 2d
depends: []
refs:
  - distribution/README.md
  - docs/10-dsh-upgrade.md#6
  - docs/13-roadmap.md#2.2
  - docs/14-governance.md#6
updated: 2026-12-02
---

## 背景

路线第 2.2 节线 7：发行目录的检查进 CI 已定。启动前检查已经在 `workspace` 工作流的镜像冒烟里经启动器跑一次；设置锁定验证还在本机跑，脚本只打印一张表、不判对错，要人对照（DSH 更新之后做什么第 6 节第 5 项）。

## 验收

- [x] 设置锁定验证对照期望自己判通过与否
- [x] 改到 `distribution/` 的 PR 上 CI 跑它
- [x] 发行目录的说明、包与应用的去向第 2.4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：加了 --check：和入库的基线比，不一致就失败；还没有进 CI
- 2026-12-02 claude：distribution 工作流：装好发行目录、过启动前检查，再跑版本核对、合成配置的基线和 settings-lock.mjs --check；在 Linux 容器里和基线一致；说明跟着改。还没在 GitHub 上跑过
- 2026-12-02 claude：已合入 PR #130
