---
id: JX-ADM-047
title: 管理端泛微 E9 目录与单点登录连接器工作台
status: review
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "antigravity"
estimate: 1d
depends: []
refs: []
updated: 2026-12-12
---

## 背景

企业接入私有化泛微 Ecology 9（如 `9.00.2303.02`）时，需要在管理端统一配置泛微连接器（目录同步许可证与单点登录参数）、查看给 OA 管理员的开通指引、按需触发或查看组织人员同步记录，并在组织管理、用户管理及登录页打通同步与泛微 OA 单点登录入口。

## 验收

- [x] 集成中心新增「企业目录与 SSO（泛微 E9）」配置工作台，支持按企业空间保存泛微地址、同步 `APPID`、一键注册握手与连通性测试、OAuth2 / E9 Token 双模单点登录配置及运维开通指引。
- [x] 支持手动立即同步组织与人员、展示最近同步摘要，并在组织管理与用户管理提供「从泛微同步」快捷入口；单测、类型检查与前端构建通过。

## 进度日志

- 2026-12-12 antigravity：创建任务
- 2026-12-12 antigravity：开始实现管理端泛微 E9 连接器配置与同步工作台
- 2026-12-12 antigravity：完成集成中心「泛微 OA 连接器」工作台（连接与白名单、RSA 握手、目录增量同步、OAuth2 / E9 Token 单点登录配置、OA 管理员开通指引）及组织管理、用户管理「泛微同步」快捷弹窗；新增 `weaver-connector.test.tsx` 并通过 `pnpm run check` 全套门禁。
- 2026-12-14 cody：合入时为保留同号的 AI 用量分析记录，将本任务从 JX-ADM-044 改为 JX-ADM-047，连接器接口随共享工作台契约归位。
