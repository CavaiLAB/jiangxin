---
id: JX-DIST-003
title: DSH 升级的两项演练：带旧状态的升级与回退
status: todo
stage: MX
area: DIST
wave: 7
priority: P1
type: test
owner: ""
estimate: 3d
depends: []
refs:
  - docs/10-dsh-upgrade.md#6
  - docs/10-dsh-upgrade.md#8.2
  - docs/13-roadmap.md#2.2
updated: 2026-12-02
---

## 背景

路线第 2.2 节线 7 列了带旧状态的升级演练与回退演练。现有的检查没有一项拿上一版用过的状态启动新版本；回退时能不能不恢复备份，也要靠回退演练确认（DSH 更新之后做什么第 6、8.2 节）。可以和第一次升级（JX-DIST-005）一起做。

## 验收

- [ ] 拿一份有会话、改过设置的状态目录，换新版本启动，核对会话能开、设置还在
- [ ] 新版本写过以后用旧版本再打开，记下哪些读不了
- [ ] 演练的做法写进发行目录的说明，结果写进 DSH 更新之后做什么

## 进度日志

- 2026-12-02 claude：创建任务
