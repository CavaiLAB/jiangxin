# 本机假模型

本机试用和测试用的假模型服务，单个文件 `server.mjs`，只用 Node 自带模块，不需要 `npm install`，也不需要任何密钥。

```bash
node tools/mock-model/server.mjs
```

默认监听 `127.0.0.1:3190`。`curl http://127.0.0.1:3190/healthz` 返回 `{"ok":true,"service":"jiangxin-mock-model"}` 就是起来了。Web 端的 `apps/web/dev.sh` 会自动起它。

## 接口

| 路径 | 协议 | 谁在用 |
|---|---|---|
| `POST /v1/chat/completions`（也接受 `/chat/completions`） | OpenAI Chat Completions，流式（SSE，含 `tool_calls` 增量和 `stream_options.include_usage`）和非流式 | 发行配置里的 `llm-pi-ai` 路由（补丁 10） |
| `POST /v1/messages`、`/anthropic/v1/messages` | Anthropic Messages，流式和非流式 | 外联检查「关之前」那一遍冒充上游官方的模型接口 |
| `GET /v1/models`（也接受 `/models`） | OpenAI 模型列表 | 列出 `jx-mock-1`、`deepseek-flash`、`deepseek-v4-pro` |
| `GET /healthz` | — | 健康检查 |

不校验密钥：请求带什么都接受，日志里只记有没有、多长。

## 怎么回

- 请求带工具、用户这一轮说的话里有以 `MOCK_CALL` 开头的行：按行调用指定的工具，见下文「MOCK_CALL」。这条排在最前，只有这种请求才走它，其余请求照下面原来的规则回。
- 用户最新说的话里（上一条模型回复之后的所有用户消息；DSH 会在用户的问题后面再追加一条运行时上下文）带「读文件」「读取文件」「read file」或「MOCK_TOOL」：回一次工具调用。优先用 DSH 的 `read` 工具读关键词后面写的文件名（没写就读 `jiangxin-demo.txt`）；请求里没有 `read` 工具时退到 `bash` 执行 `cat`。
- 上一条消息是工具结果：回一段文字，引用工具结果的开头（去掉行号和标签，最多 120 字）。
- DSH 生成会话标题的辅助请求（没有工具、系统提示里有 title、消息不超过 3 条）：回「假模型测试会话」。
- 其余：回一段固定文字，提示怎么触发工具调用。

注意关键词要连着写：「请读文件 jiangxin-demo.txt」会触发，「请再读一次文件」不会。

## MOCK_CALL

想让假模型调哪个工具，就在问题里写一行：

```text
MOCK_CALL <工具名> <JSON 参数>
```

参数是一个 JSON 对象，写到行尾；不要参数可以省略（等于 `{}`）。工具名照模型拿到的工具列表写，比如 DSH 的 `skill`、远程服务的 `mcp__excalidraw__read_me`。可以写好几行：

```text
MOCK_CALL skill {"name":"excalidraw-diagram"}
MOCK_CALL mcp__excalidraw__read_me
MOCK_CALL mcp__mock-connector__whoami
```

- 按行的顺序一次调一个：这一轮已经回来几个工具结果，就调第几个。「这一轮」从上一条不带工具调用的模型回复之后算起，所以上一轮写过的 `MOCK_CALL` 不会再被执行。
- 都调完以后回一段文字，列出每个结果的开头（去掉标签和行号，最多 120 字）。
- 工具名不在这一次请求的工具列表里：不调用，回一段文字，列出收到的工具。参数不是 JSON 对象：不调用，回一段文字说明。

两种变体：

| 写法 | 作用 |
|---|---|
| `MOCK_CALL !<工具名> <JSON 参数>` | 工具名前加 `!`：不管这一次的工具列表里有没有都照调。检查宿主拦不拦得住模型直接调用不给它的工具（例如只给 MCP 界面调用的工具） |
| `MOCK_CALL <工具名> @<名字>` | 参数从 `MOCK_MODEL_ARGS_DIR` 下的 `<名字>.json` 读，名字只能用字母、数字、下划线和短横线。参数很长、不便手打时用；没设这个目录时不调用，回一段文字说明 |

日志里每个请求的 `decision.reason` 依次是 `mock-call`（第一个）、`mock-call-next`（后面的）、`mock-call-done`（都调完了），用了 `!` 的那一次是 `mock-call-forced`，出错时是 `mock-call-unknown-tool` 或 `mock-call-bad-args`。`examples/plugins/run-local.sh` 用它驱动技能和远程服务的工具。

流式回复里，工具调用的入参按 `MOCK_MODEL_ARG_CHUNK_SIZE` 个字符一块、每块隔 `MOCK_MODEL_ARG_CHUNK_DELAY_MS` 毫秒写出来。放大这两个值，宿主就能看到模型一段一段写入参的过程（`@jx/mcp-apps` 的部分入参靠它检查）。

## 环境变量

| 变量 | 默认 | 作用 |
|---|---|---|
| `MOCK_MODEL_HOST` | `127.0.0.1` | 监听地址（容器里用 `0.0.0.0`） |
| `MOCK_MODEL_PORT` | `3190` | 监听端口；`0` 表示挑一个空闲端口，实际端口打印在标准输出 |
| `MOCK_MODEL_LOG` | `tools/mock-model/.dev/requests.jsonl` | 请求日志，每个请求一行：方法、路径、请求头（密钥类已隐去）、模型、工具名、DSH 技能目录里列出的技能名（`skillCatalog`，请求里没有技能目录时不写）、请求体里多出来的字段、怎么回的 |
| `MOCK_MODEL_LOG_BODY` | 不设 | 设成 `1`：每行日志再带上完整的请求体（`body`），要看工具定义和工具结果的全文时用。请求体里有系统提示和对话全文，日志会很大 |
| `MOCK_MODEL_DEFAULT_FILE` | `jiangxin-demo.txt` | 关键词后面没写文件名时读哪个文件 |
| `MOCK_MODEL_CHUNK_DELAY_MS` | `15` | 流式回复每块之间停多久 |
| `MOCK_MODEL_ARG_CHUNK_SIZE` | `8` | 流式的工具调用里，入参每块多少个字符 |
| `MOCK_MODEL_ARG_CHUNK_DELAY_MS` | 同 `MOCK_MODEL_CHUNK_DELAY_MS` | 流式的工具调用里，入参每块之间停多久 |
| `MOCK_MODEL_ARGS_DIR` | 不设 | `MOCK_CALL <工具名> @<名字>` 的参数文件放在哪个目录 |
| `MOCK_MODEL_EXIT_WITH_PARENT` | 不设 | 设成 `1`：标准输入读到结尾就退出。被别的进程带起来时用（桌面壳自带假模型时就这样起），父进程没了它跟着退 |

外联检查用请求日志判断模型请求里有没有夹带别的东西（`extraBodyKeys`，以及请求头里的匿名用户标识）。

## 测试

```bash
node --test tools/mock-model/test/
```

起一个真进程（随机端口），按两种协议发请求：原有的规则（读文件、工具结果之后的总结、退到 `bash`、会话标题、固定回复）照旧，`MOCK_CALL` 的逐个调用、跨轮不重复、工具名不对、参数不对、流式的工具调用增量、`!` 照调、`@<名字>` 读参数文件、入参分块的大小，以及日志里的 `skillCatalog`、默认不带请求体。桌面端自带的假模型就是这个文件（开发时直接用，打包时复制进安装包），所以它得保持单个文件、不引别的模块；改了以后在 `apps/desktop/` 里再跑一次 `npm test`。
