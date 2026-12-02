---
id: JX-QA-016
title: 管理端的无障碍自动检查进 CI，在浏览器里扫深浅色与宽窄屏
status: todo
stage: MX
area: QA
wave: 10
priority: P1
type: test
owner: ""
estimate: 3d
depends: []
refs:
  - docs/12-standards.md#3.9
  - docs/16-design.md#6
  - docs/14-governance.md#6
  - apps/console/auth/README.md
updated: 2026-12-02
---

## 背景

从 JX-QA-006 拆出来。认证页的六个页面已经在单测里用 axe 扫（jsdom，要求零 serious、零 critical），随 `frontend` 工作流进了 CI。还差两样：管理端没有自动检查；jsdom 查不了颜色对比度，也扫不了深浅色与宽窄屏，要在 CI 里起浏览器。

## 验收

- [ ] CI 里对管理端跑自动的无障碍检查，不依赖 Kun 的联调环境
- [ ] 认证页与管理端在真实的浏览器里扫，深浅色、宽窄屏都扫，查得到颜色对比度
- [ ] 门槛照设计规范第 6 节的提议：严重与关键问题为零
- [ ] 遵循的标准第 3.9、4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
