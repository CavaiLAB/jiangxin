---
id: JX-ADM-032
title: MCP 服务双模式接入（npx/uvx 沙箱与 API 转 MCP）及插件技能极简上传
status: review
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "antigravity"
estimate: 1d
depends: []
refs:
  - docs/03-product.md#4
updated: 2026-12-10
---

## 背景

重构管理端「MCP 服务」与「插件市场」创建上传体验，并提供服务器端 `npx` / `uvx` 受控隔离沙箱服务 `tools/mcp-runner/`，让 Web 托管工作区与桌面端无需本机安装运行环境、无需手写 YAML 或目录层级即可安全使用代码包 MCP、存量 HTTP API 与自定义技能。

## 验收

- [x] 新增零外部依赖的 `tools/mcp-runner/` 受控隔离沙箱服务（含 Dockerfile 与单测），支持 `npx`/`uvx` 命令与包名白名单校验、按需唤醒（空闲 15 分钟自动释放）与极速热备常驻、并发请求序号隔离与错误日志密文脱敏。
- [x] 管理端「MCP 服务」升级为「已开通 MCP / 自定义 MCP」双页签与「接入已有 MCP 服务」「API 转 MCP」双创建流程，支持标准 `mcpServers` 深色 JSON 编辑器及 OpenAPI / `curl` 导入与在线试调，同步更新静态设计样张。
- [x] 管理端「插件市场」支持浏览器原生 `.zip` / `.md` 拖拽零表单自动目录纠偏与「三格白话快写」自动合成合规技能包，通过全量类型检查、单测与前端覆盖率阈值门禁。

## 进度日志

- 2026-12-10 antigravity：创建任务
- 2026-12-10 antigravity：认领并开始实现 tools/mcp-runner 沙箱服务、MCP 双模式工作台与技能极简上传
- 2026-12-10 antigravity：完成 tools/mcp-runner 沙箱服务、MCP 双模式工作台与弹窗样式打磨、技能极简上传及 Aspire 联调验证，提交 PR
