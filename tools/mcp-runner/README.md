# tools/mcp-runner：受控 MCP 代码包（npx / uvx）沙箱服务

`tools/mcp-runner/` 把管理端「接入已有 MCP 服务」中选择的 **`MCP代码包 (npx)`** 与 **`MCP代码包 (uvx)`** 托管在独立于 Kun 核心进程的隔离沙箱内运行，将其标准输入输出（`stdio` JSON-RPC）转换为仅供 Kun 内部调用的受保护 HTTP 接口。

无论是服务器托管的 Web 工作区（DSH 实例）还是成员桌面端，都只与 Kun 的 `/api/connections/{id}/mcp` 通信，**无需在客户端本机安装 Node 或 Python，也不接触任何明文密钥**。

## 安全与资源调度边界

1. **只用 Node 24 自带模块**：无任何第三方 npm 依赖。
2. **命令与参数白名单**：
   - 仅允许 `command` 为 `npx` 或 `uvx`（始终以 `shell: false` 直接执行）；
   - 拦截 `-e`、`--eval`、`-c`、`--call`、`--require`、`--import` 等任意代码执行参数，拦截 Shell 元字符、本地相对/绝对路径以及 `http://` / `git+` 远程未受控归档；
   - 禁止外部配置覆盖 `PATH`、`HOME`、`LD_PRELOAD`、`NODE_OPTIONS`、`PYTHONPATH` 等系统敏感环境变量。
3. **密钥仅驻留内存**：Kun 从加密凭据库解密环境变量后随内部 Bearer 鉴权请求下发给本服务，本服务不落盘任何配置或密钥，子进程标准错误日志自动脱敏替换密文值。
4. **双运行模式**：
   - `on_demand`（按需唤醒，缺省）：首次收到 MCP 调用时拉起子进程并自动完成 `initialize` 握手，空闲超过 `MCP_RUNNER_IDLE_TIMEOUT_MS`（缺省 15 分钟）自动终止进程释放内存；
   - `warm`（极速热备）：调用 `/ensure` 时立即预热拉起常驻进程，多客户端并发请求通过内部请求序号重映射复用同一热备进程。

## 启动与环境变量

| 环境变量 | 说明 | 缺省值 |
|---|---|---|
| `MCP_RUNNER_TOKEN` | **必填**，Kun 调用本服务的内部 Bearer 令牌 | 无 |
| `MCP_RUNNER_HOST` | 监听地址 | `127.0.0.1` |
| `MCP_RUNNER_PORT` | 监听端口 | `7085` |
| `MCP_RUNNER_WORK_DIR` | 各连接器隔离临时工作目录根路径 | 系统临时目录下 `jx-mcp-runner` |
| `MCP_RUNNER_IDLE_TIMEOUT_MS` | `on_demand` 空闲自动释放阈值（毫秒） | `900000`（15 分钟） |

在本机跑单元测试：

```bash
node --test tools/mcp-runner/test/
```
