---
id: JX-PKG-024
title: 社区通行布局插件的本机导入器、两个样板插件与整条链的本机检查
status: done
stage: MX
area: PKG
wave: 7
priority: P1
type: feature
owner: "claude"
estimate: 3d
depends: []
refs:
  - docs/05-plugin-model.md#6
  - tools/plugin-import/README.md
  - examples/plugins/README.md
  - tools/mock-connector/README.md
updated: 2026-12-02
---

## 背景

把社区通行布局的插件（技能、远程 MCP 服务的声明）转成 DSH 能加载的技能目录和配置补丁，在本机试用、做自动化验证；要令牌的服务用假连接器顶替，模型用假模型，一条命令跑通导入、凭据与界面的整条链。平台的社区组件导入器仍是规划（一切皆插件第 6 节），这里是本机试用的工具。

## 验收

- [x] `tools/plugin-import`：导入技能和 Streamable HTTP 的远程服务，补丁只插入新行；插件里来的文字带换行或控制字符的报错，补丁用 DSH 的 YAML 解析器读回来核对结构，不跟进符号链接；`--mcp-apps` 方式把服务交给 `@jx/mcp-apps` 登记
- [x] 两个样板插件（GitHub、Excalidraw）和凭据替身；整个过程不用真的令牌、不登录任何账号
- [x] 假连接器 `tools/mock-connector`：要 Bearer 令牌的最小 MCP 服务，能挂 MCP 界面夹具和「攻击者」地址；假模型加 `MOCK_CALL` 与入参分块
- [x] `examples/plugins/run-local.sh` 的全部阶段在本机通过，起的进程按记下的进程号停
- [x] 三个工具的单测通过：`node --test tools/mock-model/test/`、`tools/mock-connector/test/`、`tools/plugin-import/test/`
- [x] 入口文件、包的去向表与更新日志跟上

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始：认领
- 2026-12-02 claude：合了主干，提交拆成五个；run-local.sh 全部阶段、三个工具的单测、根上的 check 都过；更新日志的 PR 链接开 PR 以后补
- 2026-12-02 claude：开 PR #133
- 2026-12-02 claude：随 PR #133 合入
