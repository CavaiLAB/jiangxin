# 开发任务看板

## 功能介绍

`@jx/dev-tasks` 直接读写工作区仓库的 `pm/tasks/` 文件，提供看板、任务详情，以及配套的本机 MCP 连接器和 `dev-task` 技能。

## 如何使用

1. 在仓库根运行 `pnpm run dev:plugin -- plugins/dev-tasks`，打开打印的地址，把有 `pm/tasks/` 的仓库添加为工作区。
2. 点侧栏「开发任务」，选仓库、打开任务卡，可认领、改状态或勾选验收。第一次写入时填写署名。
3. 点「交给 Agent」会打开带有任务内容的新会话，核对提示词后再发送。要让 Agent 直接读写看板，按[插件说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/dev-tasks/README.md)导入配套连接器和技能。

## 代码位置

- 工作区看板见 [plugins/dev-tasks/src/client/DevTasksPage.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/dev-tasks/src/client/DevTasksPage.tsx)。
- 任务读写接口见 [plugins/dev-tasks/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/dev-tasks/src/index.ts)。
- 本机 MCP 服务见 [plugins/dev-tasks/src/connector/server.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/dev-tasks/src/connector/server.ts)。
- 配套技能见 [plugins/dev-tasks/skills/dev-task/SKILL.md](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/dev-tasks/skills/dev-task/SKILL.md)。
