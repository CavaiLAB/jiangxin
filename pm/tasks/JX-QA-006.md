---
id: JX-QA-006
title: 无障碍的自动检查进 CI
status: done
stage: MX
area: QA
wave: 10
priority: P1
type: test
owner: "claude"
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

无障碍做到 WCAG 2.2 的 AA 级、CI 里加自动检查已定（设计规范第 6 节）。现在只有认证页的浏览器流程里有 axe，它要 Kun 的本机联调环境，在本机跑，没有进 CI；认证页以外的界面没有自动检查（遵循的标准第 3.9 节）。

## 验收

- [x] CI 里对认证页跑自动的无障碍检查，不依赖 Kun 的联调环境：六个页面在单测里用 axe 扫（jsdom）
- [x] 门槛照设计规范第 6 节的提议：严重与关键问题为零
- [x] 遵循的标准第 3.9、4 节与协作约定第 6 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：只做了认证页：六个页面在单测里用 axe 扫（jsdom，零 serious、零 critical），随 frontend 工作流进了 CI；文档跟着改。差：管理端没有自动检查；jsdom 查不了颜色对比度、深浅色与宽窄屏，要在 CI 里起浏览器才查得了
- 2026-12-02 claude：已合入 PR #130；拆为 JX-QA-016：管理端，以及在浏览器里扫深浅色、宽窄屏与颜色对比度挪过去，这里的验收改成已交付的三条
