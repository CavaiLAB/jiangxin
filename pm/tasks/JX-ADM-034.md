---
id: JX-ADM-034
title: 管理端统一「插件中心」重构与 Notion 极简两步上架体验
status: doing
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "antigravity"
estimate: 1d
depends:
  - JX-ADM-032
refs:
  - docs/03-product.md#4
updated: 2026-12-11
---

## 背景

将管理端原先分散且堆砌底层协议参数的「MCP 服务」与「插件市场」合并收拢为与客户端心智一致的单一「插件中心」，以 Notion 官方 MCP 与复合技能插件包为标杆，实现「点选精选模板或粘贴一个网址 / 拖入一个包 → 后端自动识别 OAuth 并动态注册 → 一键上架对空间开放」的极简体验。

## 验收

- [ ] 管理端左侧导航收拢为单一「插件中心」（兼容 `plugins` 与 `mcp-services` 路由，关联空间连接器用量视图），主界面精简为精选一键上架栏与「本空间已启用 / 全部插件库」卡片网格，底层工具开关与安全域名收进单插件设置抽屉。
- [ ] 唯一 `+ 添加插件` 向导提供「通过网址或配置添加（支持单行 URL、命令行或 JSON 自动识别 + OAuth 个人登录/企业共享密钥二选一）」「上传插件包或创建技能（兼容 `mcp_config.json` 与 `serverUrl` 整包联动上架）」「内部 HTTP 接口转插件」三条清晰路径，并内置 Notion、GitHub 等一键预填模板。
- [ ] 本机联调环境 `tools/dev-env/` 默认装配本地受控出网 CONNECT 代理与连接器凭据库，更新静态设计样张，全量单测与前端覆盖率门禁全部通过。

## 进度日志

- 2026-12-11 antigravity：创建任务并认领开始重构管理端统一「插件中心」与 Notion 两步上架流程
