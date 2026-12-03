---
id: JX-PKG-034
title: 连接器代持授权的端到端：假授权服务器、假连接器、真的 Kun、托管实例
status: review
stage: MX
area: PKG
wave: 7
priority: P1
type: test
owner: "cody"
estimate: 2d
depends: [JX-PKG-032, JX-PKG-033]
refs:
  - docs/20-plugin-standard.md
  - tools/mock-oauth/README.md
updated: 2026-12-03
---

## 背景

连接器代持授权这条线各段分开做：Kun 的代持组件与代发（S1-IDP-049、S1-IDP-050）、工作区服务的对接（JX-PKG-032）、页面（JX-PKG-033）。各段合入以后要有一条从头到尾的检查。本机的替身已有：假授权服务器 `tools/mock-oauth/`、假连接器 `tools/mock-connector/` 的 OAuth 方式、假模型 `tools/mock-model/`；本机起真的 Kun 用 `tools/dev-env/`。

不用真的第三方账号和令牌。

## 验收

- [x] 一条脚本在本机起：真的 Kun、假授权服务器、假连接器、假模型、一个托管实例
- [x] 走通：管理员打开连接器，成员连接，对话里模型调到连接器的工具并拿到结果，成员断开以后再调得到「要连接」的错误
- [x] 走通失败的几条：没打开、授权被拒、刷新失败、对方吊销
- [x] 检查实例的文件、环境、日志和对话记录里没有第三方令牌，也没有成员的访问令牌
- [x] 两个租户、两个成员互相拿不到对方的连接
- [x] 说明里写清怎么跑、要多久、哪几步没覆盖

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 cody：接入真实工作区门户、临时 HTTPS、两租户三成员和逐字凭据扫描。
- 2026-12-03 cody：三台真实托管实例的工具对话已跑通。强停验收容器后，容器、网络、数据库卷及临时目录均已清除。独立复核与复跑记录见 #159。
