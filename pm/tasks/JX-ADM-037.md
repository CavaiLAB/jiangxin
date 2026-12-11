---
id: JX-ADM-037
title: 管理端统一分类化「插件中心」重构、DSH Market 精选源与邀请成员三卡工作台
status: done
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

- [x] 管理端左侧导航收拢为单一「插件中心」（兼容 `plugins` 与 `mcp-services` 路由，关联空间连接器用量视图），主界面按主分类分组双列展示并配备「主题 / 部门 / 行业」三维类别与标签全景筛选面板，底层工具开关与安全域名收进单插件设置弹窗。
- [x] 右上角 `添加` 菜单提供「上传插件包（支持 `.zip` 含连接器与技能复合包及 `.md` 单技能）」「添加自定义连接器（单行服务地址自动识别 OAuth 2.1 动态客户端注册）」「创建技能或接口插件（快写技能与 HTTP API 转连接器）」「添加市场（浏览 `DSH Market` 来源一键上架 Notion/GitHub/Linear/Figma 与从 Git 仓库添加）」。
- [x] 本机联调环境 `tools/mcp-runner/` 与 `tools/dev-env/` 默认装配受控数字 IP `HTTP CONNECT` 安全出站隧道，更新静态设计样张，全量单测与前端覆盖率门禁全部通过。

## 进度日志

- 2026-12-11 antigravity：创建任务并认领开始重构管理端统一「插件中心」与 Notion 两步上架流程
- 2026-12-11 antigravity：完成分类与多维标签体系、DSH Market 精选目录、统一插件中心界面与弹窗、本地安全 CONNECT 出站隧道及全量单测验证
- 2026-12-11 antigravity：完成全站六大一级导航与 JNPF 局部表格刷新/列设置版式统一、集成中心样式精修、「邀请成员」三卡工作台（邀请码/链接/二维码）及受邀页动态级联选下级部门
