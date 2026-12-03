---
id: JX-PKG-032
title: 托管工作区里能用连接器：工作区服务把实例的连接器请求转给 Kun 的代发
status: review
stage: MX
area: PKG
wave: 7
priority: P1
type: feature
owner: "cody"
estimate: 3d
depends: []
refs:
  - docs/20-plugin-standard.md
  - plugins/mcp-apps/README.md
updated: 2026-12-03
---

## 背景

托管工作区关闭 Agent 运行时通用的 MCP 管理器（`apps/web/managed/host.yml`）。本任务为管理员预先登记的工具增加了只读入口。

连接器要认人时，Kun 身份服务代持第三方令牌。网关按成员访问令牌转发 `/api/connections/{connectorId}/mcp`，S1-IDP-050 已合入 [Kun #211](https://github.com/CavaiLAB/kun/pull/211)。工作区门户用 [Kun #213](https://github.com/CavaiLAB/kun/pull/213) 的正式接口在服务端验证成员的访问令牌。

实例凭自己独有的票据访问门户固定内网地址。门户按受信清单核对请求，只有它能使用登录会话的成员访问令牌。配置、票据轮换和检查命令见[工作区服务说明](../../services/workspace/README.md#托管实例的连接器)。

本文不做：Kun 一侧的组件；「我的连接」页（JX-PKG-033）；自动连接。

## 验收

- [x] 写出设计：实例怎么向工作区服务证明自己是哪个实例，工作区服务怎么对上成员；实例里不出现成员的访问令牌和第三方令牌
- [x] 工作区服务有一个连接器入口，把请求流式转给 Kun 的代发；只转给配置里的 Kun 地址；只带协议要的头
- [x] 托管实例里能登记连接器：只能指向工作区服务的入口，模型和实例里的代码改不了这个地址
- [x] 界面插件 `plugins/mcp-apps/` 在托管实例里能用，或者写明为什么这一步不开、差什么
- [x] Kun 回的七个连接错误码原样到对话里，成员看得懂下一步（去「我的连接」页连接、重新授权、找管理员打开）
- [x] 用例：一个实例拿不到别的成员、别的租户的连接；实例伪造成员身份的请求被拒
- [ ] 隔离、鉴权、凭据这几处改动另做一次只读的安全复核

## 进度日志

- 2026-12-03 claude：创建任务
- 2026-12-03 cody：接入已合入 Kun 主干的 MCP 代发。先核对实例绑定、入口、平台登记和托管插件的能力边界。
- 2026-12-03 cody：发布的 DSH 经正常启动器、会话创建与对话，成功调用只读登记的 `mcp__work-orders__whoami`，得到仓库假连接器的指定账号。七类授权错误均出示原码与对应操作，普通工具错误的原文未进入对话。托管界面暂不开，接入条件见 [MCP Apps 说明](../../plugins/mcp-apps/README.md#托管工作区)。
- 2026-12-03 cody：在 Kun 主干 `d3fb7d14` 上运行真实门户。两个租户的三份签名会话分别核对成员，错误票据、跨成员和跨租户协议会话、伪造身份头、界面专用及临时撤回的工具均被拒绝。换绑中止已有 WebSocket 和 SSE，验签期间轮换或移除票据均拦下原请求。两套独立检查由 workspace CI 执行，真实 Kun 加托管 DSH 的整条对话另由 JX-PKG-034 验收。
- 2026-12-03 cody：实现和托管 DSH、真实门户检查已完成，交独立只读复核与 CI。
