---
id: JX-DIST-007
title: 升级 DSH 的说明补上桌面壳单测里写死的版本号
status: done
stage: MX
area: DIST
wave: 7
priority: P2
type: doc
owner: "claude"
estimate: 0.5d
depends: []
refs:
  - docs/10-dsh-upgrade.md#5
  - apps/desktop/README.md
  - apps/desktop/tests/isolation.test.js
updated: 2026-12-02
---

## 背景

DSH 更新之后做什么第 5 节逐行核对过升级要改的地方。桌面壳的单测 `apps/desktop/tests/isolation.test.js` 里有一条写死了钉的 DSH 版本号，升级时要跟着改，不然单测不过；这一处桌面壳的说明里没有提。第 5 节列的其余几处，各自的说明里都写了。

## 验收

- [x] 桌面壳的说明写明升级 DSH 时要改这条单测里的版本号
- [x] 第 5 节那一行「说明里没有提」的标注跟着去掉

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：桌面壳的说明与第 5 节都写了，核对脚本也查这一处
- 2026-12-02 claude：随 PR #128
- 2026-12-02 claude：已合入 PR #128
