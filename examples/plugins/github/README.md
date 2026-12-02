# GitHub 样板插件

演示带登录的连接器怎么接：GitHub 的远程 MCP 服务（`https://api.githubcopilot.com/mcp/`），加一个技能 `github-issue-from-report`，把用户描述的缺陷或需求整理成 issue。

| 文件 | 内容 |
|---|---|
| `.claude-plugin/plugin.json` | 清单 |
| `.mcp.json` | 远程服务 `github`，`type: http`，只有地址，不带任何请求头 |
| `skills/github-issue-from-report/SKILL.md` | 技能：定仓库、查重、按模板写草稿、请用户确认、创建、回报 |

## 登录

`.mcp.json` 里不放令牌。导入时用 `--credential github=<引用名>`，补丁里的请求头就写成 `Authorization: Bearer ${credential:<引用名>}`，令牌放在 DSH 的凭据库里，由 DSH 连接时展开（见 [插件导入器](../../../tools/plugin-import/README.md)）。

GitHub 的远程服务不带令牌时回 401，`WWW-Authenticate` 里给出 OAuth 受保护资源元数据的地址（2026-12-02 实测）。DSH 没有 OAuth 流程，所以现在只能走令牌这条路。令牌由谁取、怎么交给 DSH，平台另有设计，不在这个样板里。

本仓库的自动化验证不用任何真实的 GitHub 令牌：GitHub 这一路只验证补丁生成得对，另外可以选跑一次「不带令牌请求得到 401」（`JX_CHECK_GITHUB_401=1 examples/plugins/run-local.sh`，要联网）。「带上令牌以后能连上、令牌送到了服务端」由本机假连接器顶替验证，见 [examples/plugins/](../README.md)。

凭据库里没有令牌时，`github` 服务不去连，它的工具不出现在工具列表里；技能照样在技能目录里，模型照样能读到正文。技能正文里写了这种情况怎么办：告诉用户先在平台上连接 GitHub，不让用户把令牌贴进对话。

## 用到的工具

技能里写的是服务端的工具名，模型在 DSH 里看到的是 `mcp__github__<工具名>`。对照 GitHub 远程服务的说明（github/github-mcp-server 的 README，2026-12-02 核对）：

| 工具 | 技能里怎么用 |
|---|---|
| `search_issues` | 查重：`query`、`owner`、`repo`，`perPage: 10` |
| `issue_read` | `method: "get"`，读疑似重复的 issue |
| `add_issue_comment` | 确认重复时，在已有的 issue 下补充信息 |
| `get_label`、`list_issue_types` | 可选：核对标签、看可选的 issue 类型 |
| `issue_write` | `method: "create"`：用户明确同意以后才创建 |

这几个工具都在 `issues` 工具集里，`issues` 是服务端默认开启的工具集之一（默认的还有 `context`、`repos`、`pull_requests`、`users`）。服务端改了工具名或参数时，这份技能要跟着改。
