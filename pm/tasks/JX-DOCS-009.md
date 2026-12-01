---
id: JX-DOCS-009
title: 本机联调环境：一条命令在本机起真的 Kun 加假模型，桌面端对着它做端到端验证
status: done
stage: MX
area: DOCS
wave: 1
priority: P1
type: infra
owner: "claude"
estimate: 3d
depends: []
refs:
  - tools/dev-env/README.md
  - apps/desktop/README.md
updated: 2026-12-02
---

## 背景

桌面端、管理端、认证页要对着真的平台联调，原来只能借已部署的环境或照 Kun 的说明手工搭。在 tools/dev-env/ 放一个脚本：起数据库与缓存、构建并运行 Kun 的平台宿主（同进程的身份服务，启用模型组件）与网关、起假模型上游，种好平台运营、演示工作空间、桌面客户端的登记和开放的模型。

## 验收

- [x] `tools/dev-env/dev-env.sh up`、`status`、`env`、`down`、`down --purge`：只动自己前缀的容器与卷，只按记下的进程号停自己起的进程
- [x] 凭据都在运行时随机生成，只写进忽略清单里的状态目录，脚本不打印
- [x] 桌面端 `npm run e2e:dev-env` 不开窗口，用真的 DSH 对着它走完登录、模型目录、对话、退出后吊销
- [x] 管理端经网关的 HTTPS 监听能登录；认证页与管理端改了构建产物刷新就生效
- [ ] 在 Linux 上跑一遍；装好的应用窗口里的整条流程另见 JX-DSK-004

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：脚本、说明与端到端验证在分支上，本机从空库起、停、再起都走过
- 2026-12-02 claude：开 PR #127
- 2026-12-02 claude：已合入 PR #127
