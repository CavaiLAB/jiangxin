---
id: JX-PKG-004
title: 页面插件两边都能装：DSH 右侧的适配与样板
status: todo
stage: MX
area: PKG
wave: 8
priority: P0
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - docs/03-product.md#4
  - docs/11-development.md#11
  - docs/15-packages.md#2.2
updated: 2026-12-02
---

## 背景

「待确认」这一页已定做成页面插件，DSH 的右侧和管理端装同一份；其余页面是不是也这样、两边的适配怎么写、页面的数据走哪条路，延期，要先有设计，先做出适配的样板（产品形态第 4 节）。`@jx/platform` 要补齐 DSH 一侧的桥接层（包与应用的去向第 2.2 节）。确认卡的最小一圈要用到它，所以排得靠前。

## 验收

- [ ] 适配的设计写进在平台上做开发第 4 节或产品形态第 4 节，标「提议」；页面的数据走哪条路写在里面
- [ ] 一个只有浏览器一半的页面插件，不改代码同时装进管理端和 DSH 的右侧
- [ ] 两边的装法各有测试或可复现的核对步骤

## 进度日志

- 2026-12-02 claude：创建任务
