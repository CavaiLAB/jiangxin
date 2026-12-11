# 许可证与实现说明

`@jx/telemetry-reporter` 为匠心平台自研宿主插件，采用 `MIT` 许可证发布。

插件仅使用宿主公开的会话生命周期事件与 `'session-telemetry/record'` 脱敏瀑布流扩展点，不连接任何第三方公网收集器；仅当运行环境显式接入匠心平台统一模型网关（`/api/models/v1` 或 `JX_PLATFORM_TELEMETRY_URL`）时，才按配置的 `L1` / `L2` / `L3` 隐私级别向平台内部网关批量投递归因指标。
