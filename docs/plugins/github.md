# GitHub 连接器示例

## 功能介绍

这个社区插件样板把 GitHub 远程 MCP 服务与 `github-issue-from-report` 技能放在一起。技能可以查重、起草 issue，并在用户确认后提交。

## 如何使用

按[样板导入说明](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/README.md#导入)导入 `examples/plugins/github`，用 `--credential github=JX_GITHUB_MCP_TOKEN` 指定凭据引用，把有相应权限的令牌放入 DSH 凭据库。加载生成的补丁后，在对话中给出仓库和问题描述，让 Agent 查重并起草 issue。

## 代码位置

- 远程服务声明见 [examples/plugins/github/.mcp.json](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/github/.mcp.json)。
- 整理 issue 的技能见 [examples/plugins/github/skills/github-issue-from-report/SKILL.md](https://github.com/CavaiLAB/jiangxin/blob/main/examples/plugins/github/skills/github-issue-from-report/SKILL.md)。
