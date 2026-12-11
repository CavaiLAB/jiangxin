---
id: JX-ADM-035
title: 模型服务的自托管供应商改接 GPUWorks，接收推理服务发布的候选模型
status: done
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "cody"
estimate: 2d
depends: []
refs:
  - apps/console/README.md
updated: 2026-12-11
---

## 背景

模型服务页里自托管的那一项「Jiangxin-匠心模型服务」现在按 GPUStack 写，推理服务改为 GPUWorks 以后要改接 GPUWorks（Kun 侧供应商取值 `gpuworks`）。「算力与推理」里的推理服务发布到模型目录以后，候选模型出现在这一项下，管理员照现有流程配能力、积分倍率、TPM 与开放范围，再开放。管理端是唯一的使用入口，推理服务（GPUWorks）自带的界面只给平台运维在内网用。浏览器不直连推理服务：页面调 Kun 的模型服务管理面，Kun 判权限、记审计，再用它持有的管理令牌调推理服务。推理服务自己的账号与角色不进平台的权限，页面与按钮都对应 Kun 的权限点，在「菜单管理」和角色里配。

## 验收

- [x] 「Jiangxin-匠心模型服务」改接 GPUWorks，界面与 README 里不再写 GPUStack 是自托管的那一项
- [x] 推理服务发布的候选模型带来源标记（来自哪个部署），点开能跳到「算力与推理」里对应的推理服务
- [x] 部署缩到零、停止或删除后，对应模型显示「不可用」，不自动下线、不自动删除
- [x] `pnpm --filter @jx/console check` 通过
- [x] GPUWorks 供应商配置支持内网管理地址与独立的平台令牌，编辑显示掩码且留空可保留。

## 进度日志

- 2026-12-11 antigravity：创建任务
- 2026-12-11 cody：切换自托管供应商预设并对接部署来源投影。

- 2026-12-11 cody：发布来源与不可用状态已通过假接口，跳转随 JX-ADM-034 路由和 S1-MGW-026 的真实目录投影联调验收。
- 2026-12-11 cody：GPUWorks 供应商和候选来源在假接口通过，联调随一期。
- 2026-12-11 cody：按裁定推进 GPUWorks 管理地址与令牌在线配置
- 2026-12-11 cody：GPUWorks 管理地址及令牌字段已通过提交与掩码保留回归
- 2026-12-11 cody：Spark 2 直连 qd 的 GPUWorks v26.12.0。用浏览器从「模型服务」候选行点击「来自推理部署 #3」，落到对应的 qwen4-35b-a3b 实例详情。
