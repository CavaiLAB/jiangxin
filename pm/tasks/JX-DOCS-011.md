---
id: JX-DOCS-011
title: 记忆一篇：短期交给 DSH，长期做成平台上的能力
status: doing
stage: MX
area: DOCS
wave: 7
priority: P1
type: doc
owner: "claude"
estimate: 1d
depends: []
refs:
  - docs/19-memory.md
updated: 2026-12-02
---

## 背景

把记忆这一部分的设计写成一篇放进 docs/：一次会话之内的事由 DSH 管，跨会话的记忆做成平台上的能力；写明已定的事、提议的做法和待定的事项。接进站点目录、主页的文档列表和 AGENTS.md 的文档清单。

## 验收

- [ ] `docs/19-memory.md`：产品负责人定了的标「已定」，其余标提议，要他定的列在文末的「待定」；说现状的地方写清「已有」还是「规划」
- [ ] 引用别的篇的地方，章节号和原话对着主干核过
- [ ] 登记进 `docs/_meta.json`；主页的文档列表、`AGENTS.md` 的文档清单带上它；《Agent 协同》里说到记忆的地方指过来
- [ ] 在 `website/` 下 `pnpm build` 通过：没有死链、失效的锚点和画不出来的图
- [ ] 更新日志加一条

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始：文档已写成，登记进站点目录与入口文件，等检查
