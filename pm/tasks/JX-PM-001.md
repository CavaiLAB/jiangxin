---
id: JX-PM-001
title: 建匠心的任务看板：任务文件、看板命令、看板页与任务文件的 CI 校验
status: done
stage: MX
area: PM
wave: 10
priority: P1
type: infra
owner: "claude"
estimate: 2d
depends: []
refs:
  - pm/README.md
  - tools/pm.py
  - pm/_template.html
  - .github/workflows/pm.yml
  - docs/14-governance.md#4
updated: 2026-12-02
---

## 背景

协作约定第 4 节定了任务跟代码走，匠心在本仓库建一个和 Kun 一样的任务看板，人和编码代理用同一套命令。本任务照 Kun 的格式把它建起来：一个任务一个文件，命令同名，编号与领域按匠心的实际分法，并补上从路线、平台主页、各篇的待定与仓库里的 PR 整理出的第一批任务。

## 验收

- [x] `pm/tasks/` 下一个任务一个 Markdown 文件，头部字段、状态取值与进度日志的写法和 Kun 的一样
- [x] `tools/pm.py` 有 `validate`、`build`、`list`、`stats`、`add`、`set`，用法和 Kun 的同名命令一样；文件头写明来源与原作的许可声明
- [x] 编号 `JX-<领域>-<序号>`，领域、里程碑与工作线的取值写进 `pm/README.md`
- [x] 第一批任务覆盖路线的里程碑与工作线、平台主页「还没有的」、各篇的待定与还没做的、已合入的大块工作、协作约定第 6 节要接进 CI 的检查与第 7 节的版本矩阵；`validate` 通过
- [x] `python3 tools/pm.py build` 在本机生成看板页，生成物不进 git
- [x] `.github/workflows/pm.yml` 在改到任务目录或看板脚本时跑 `validate`，只读权限，官方的 Action 按提交钉住
- [x] 协作约定第 4 节改成现状，引用它的路线、包与应用的去向、遵循的标准跟着改
- [x] 开 PR 时置 review，合入以后置 done

## 进度日志

- 2026-12-02 claude：创建任务并认领
- 2026-12-02 claude：看板命令、模板、说明、CI 校验与第一批任务在分支上，`validate` 通过、看板能生成；还没有开 PR
- 2026-12-02 claude：开 PR #126
- 2026-12-02 claude：已合入 PR #126
