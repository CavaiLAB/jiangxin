---
id: JX-DOCS-014
title: 接手指南与客户端界面设计稿写进文档站
status: done
stage: MX
area: DOCS
wave: 7
priority: P1
type: doc
owner: "claude"
estimate: 0.5d
depends: []
refs:
  - docs/21-handover.md
updated: 2026-12-03
---

## 背景

规范、组件、插件、连接器各有文档，缺一页告诉接手的人或编码代理从哪读起、一件活怎么接着做；客户端界面的设计稿还没有公开的落点。

## 验收

- [x] `docs/21-handover.md`：先读什么、一件活怎么走、接别人做到一半的活、容易踩的几条、组件与插件与连接器与客户端界面各在哪
- [x] `docs/22-client-design.md`：客户端界面的设计稿带示意图，写明已定、提议、做不做得到与开工次序；图里没有真实的企业、人名与数据
- [x] 两页登记进 `docs/_meta.json`、根目录 `README.md` 的文档表与 `AGENTS.md`
- [x] 在 `website/` 下 `pnpm build` 通过

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 claude：两页写完，站点构建通过后开 PR
- 2026-12-03 claude：随 #149 合入，文档站已发布两页
