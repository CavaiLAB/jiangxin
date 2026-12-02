---
id: JX-QA-007
title: shell 脚本变量写法的检查进 CI
status: done
stage: MX
area: QA
wave: 10
priority: P2
type: infra
owner: "claude"
estimate: 0.5d
depends: []
refs:
  - AGENTS.md
  - docs/12-standards.md#3.2
  - tools/check-shell-vars.mjs
updated: 2026-12-02
---

## 背景

`AGENTS.md` 要求改了 shell 脚本跑 `node tools/check-shell-vars.mjs`。遵循的标准第 3.2 节写着这项检查在本机跑；匠心的代码检查要接进 CI 已定。

## 验收

- [x] 改到 `*.sh` 或这个检查脚本的 PR 上，CI 跑一遍变量写法的检查
- [x] 遵循的标准第 3.2 节的现状跟着改

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：checks 工作流每个 PR 都跑 node tools/check-shell-vars.mjs；标准第 3.2 节跟着改。还没在 GitHub 上跑过
- 2026-12-02 claude：已合入 PR #130
