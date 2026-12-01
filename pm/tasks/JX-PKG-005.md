---
id: JX-PKG-005
title: 「待确认」页面插件：DSH 右侧与管理端装同一份
status: todo
stage: M2
area: PKG
wave: 8
priority: P0
type: feature
owner: ""
estimate: 5d
depends: [JX-PKG-004]
refs:
  - docs/03-product.md#5
  - docs/08-agent-collaboration.md#6
  - docs/09-dsh-integration.md#8.2
updated: 2026-12-02
---

## 背景

「待确认」做成只有浏览器一半的页面插件，DSH 的右侧和管理端装同一份，在管理端里就是待办页；等人点头的事记在平台，只有一份记录，一处办了别处一起消失（产品形态第 5 节）。随确认卡的最小一圈先做，对应里程碑 M2；任务与动作的接口照 Kun 的 S1-RT-041 定下的契约。

## 验收

- [ ] 列出等我点头的全部任务，内容按任务去平台取，不用模型写的文字
- [ ] 点击由浏览器带着本人的登录直接交给平台，不经过模型，也不经过 DSH 实例
- [ ] 同一份插件装在 DSH 的右侧与管理端；一处办了，另一处随之消失
- [ ] 单测覆盖列表、同意、拒绝与已失效几种状态

## 进度日志

- 2026-12-02 claude：创建任务
