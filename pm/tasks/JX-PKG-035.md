---
id: JX-PKG-035
title: DSH 插件「开发任务」：看板加交给 Agent，带连接器与技能
status: review
stage: MX
area: PKG
wave: 10
priority: P1
type: feature
owner: "claude"
estimate: 5d
depends: []
refs:
  - pm/README.md
  - docs/05-plugin-model.md
updated: 2026-12-03
---

## 背景

先做一个 DSH 插件来管开发任务。任务来源就是工作区仓库里 `pm/tasks/*.md` 的任务文件，不要后端；人、命令行（`tools/pm.py`）和编码代理用同一份。第一版做到「看板加交给 Agent」：看板和详情，能认领、改状态、写进度、勾验收、新建；任务上有「交给 Agent」，在那个仓库对应的工作区开一个新会话，把任务的背景和验收带进去。

插件自己也照连接器与技能的通行布局：带一个连接器（MCP 服务，给 Agent 查任务、建任务、改状态、写进度）和一个技能（教 Agent 照仓库的规矩做任务），能被插件导入器导入。Kun 的任务文件也要能认（编号与取值照 Kun 的 `scripts/pm.py`）。不进发行目录。

## 验收

- [x] 核心库：解析与写回任务文件，规则与 `tools/pm.py` 一致，写回只动要改的行；对本仓库全部任务文件读出再写回字节不变；改状态、认领、追加日志、勾验收、新建之后 `python3 tools/pm.py validate` 仍通过；Kun 的任务文件能全部读出
- [x] 宿主一半：同源路由，仓库取自 DSH 已知的工作区；只读写 `pm/tasks/<编号>.md`，编号校验、越界与符号链接挡住、写入走临时文件加改名，错误只回短句
- [x] 浏览器一半：侧栏入口与整页看板、筛选、详情抽屉，认领、改状态、写进度、勾验收、新建、打开任务文件、交给 Agent；读取中、空、出错、没有任务目录几种状态；中英文、深浅色、键盘可达
- [x] 连接器与技能：`.claude-plugin/plugin.json`、`.mcp.json`、`skills/dev-task/SKILL.md`；连接器的工具与核心库的操作一一对应，入参全部校验；导入器导入后 Agent 一侧看得到技能和工具
- [x] `pnpm --filter @jx/dev-tasks check` 与仓库根的 `pnpm run check` 通过；在真的 DSH 里装上看过（看板、抽屉、浅色深色、交给 Agent）
- [x] 文档跟着改：插件 README、`plugins/README.md`、`CHANGELOG.md`、`docs/15-packages.md`、`distribution/docs/touchpoints.md`

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 claude：开始
- 2026-12-03 claude：六条验收都做完：包检查与根检查通过，真的 DSH 里看过看板、抽屉、浅色深色与交给 Agent，导入后 Agent 看得到技能和八个工具；只在本地提交，交主会话评审
- 2026-12-03 codex：接手插件读写、导入和工作线选择的复核修改
- 2026-12-03 codex：插件读写、导入、显式工作线和交回草稿已提交，等待独立验收
- 2026-12-03 antigravity：独立安全复核后完成全面加固（导入器环境变量/路径穿越/重名顺序/TOCTOU/回溯正则/原型安全、连接器有界流式读与 schema 范围校验、核心与抽屉状态修复）；因原编号 JX-PKG-031 与主干已合入的 #146 撞号，且主干 #147 已占至 JX-PKG-034，合入最新主干并改号为 JX-PKG-035，保留评审状态待产品裁定与推送
