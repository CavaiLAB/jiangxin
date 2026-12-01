---
id: JX-PM-002
title: 汇总看板：把 Kun 的任务汇进匠心的看板
status: todo
stage: MX
area: PM
wave: 10
priority: P2
type: infra
owner: ""
estimate: 3d
depends: [JX-PM-001]
refs:
  - docs/14-governance.md#4
  - pm/README.md
updated: 2026-12-02
---

## 背景

协作约定第 4 节定了各仓库各有一份任务目录，`jiangxin` 放汇总看板。两个仓库的任务文件格式一样，编号的前缀分得开（匠心是 `JX-`，Kun 是 `S1-` 至 `S4-`），汇总时看前缀就知道是哪个仓库的任务。

## 验收

- [ ] 汇总看板从两个仓库主干上的任务文件生成，同一个页面里能按仓库筛选
- [ ] 两个仓库的领域、阶段（Kun 的阶段、匠心的里程碑）与工作线并排显示，不混成一套取值
- [ ] 任务文件与 `refs` 的链接各指回自己的仓库
- [ ] 写明汇总看板怎么取两边的任务文件、在哪里生成和查看；两边的 `validate` 照旧各管各的

## 进度日志

- 2026-12-02 claude：创建任务
