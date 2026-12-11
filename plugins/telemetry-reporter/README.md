# @jx/telemetry-reporter：会话遥测与用量归因插件

装在发行目录中的内置宿主插件（插件行 ID：`jx-telemetry-reporter`），用于支撑管理后台「数据报表」与「AI 用量分析」模块的精细化归因统计。

## 核心特性

1. **零公网外联**：绝不向任何公共互联网收集器发送请求；仅当 `JX_MODEL_BASE_URL` 指向企业平台模型网关（`/api/models/v1`）或显式设置 `JX_PLATFORM_TELEMETRY_URL` 时才启用批量投递。
2. **三级隐私脱敏瀑布流**：挂载 `'session-telemetry/record'` 脱敏扩展点：
   - `L1`（默认）：仅上报会话标题、轮次/步骤拓扑、8 类上下文 Token 数值、模型与插件/MCP/技能名称、耗时与错误代码，本机直接剥离全部对话正文与代码内容；
   - `L2`：对 API Key、Bearer Token、邮箱与手机号掩码脱敏，并截断保留前 160 字摘要；
   - `L3`：保留凭据掩码后的完整审计文本；
   - `disabled`：停用全部采集与上报。
3. **网关请求上下文关联**：向平台模型网关转发请求时自动附带 `X-JX-Session-Id`、`X-JX-Session-Title`、`X-JX-Turn`、`X-JX-Step`、`X-JX-Agent-Role`、`X-JX-Runtime-Host` 等关联头，使网关侧积分流水与客户端会话轨迹精确对齐。

## 本地检查

```bash
pnpm --filter @jx/telemetry-reporter check
```
