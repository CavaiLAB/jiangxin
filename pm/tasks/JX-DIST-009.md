---
id: JX-DIST-009
title: 发行目录与托管实例的预设配上压缩的参数，上下文短的模型和中文会话也能正常压缩
status: done
stage: MX
area: DIST
wave: 7
priority: P1
type: fix
owner: "claude"
estimate: 1d
depends: []
refs:
  - docs/19-memory.md#4.2
  - docs/10-dsh-upgrade.md#5
  - distribution/README.md
updated: 2026-12-03
---

## 背景

发行目录用的是 DSH 自动压缩的缺省参数：给摘要留 65536 个 token，用到 80% 开始压缩，原样保留最近 16%。上下文 8.2 万及以下的模型算不出能用的压缩位置，自动压缩不启用，会话长满以后卡住；DSH 按 4 个字符一个 token 估新加的内容，中文会话里原样保留的一段实际是预算的两三倍，上下文 8.4 万到 12.8 万的模型压完仍高于压缩的位置，每一轮都多发摘要请求。

参数改成余量 4096、触发比例 0.75、原样保留 5%，落进发行目录的四个会话预设和托管实例的三个预设，桌面端跟着发行目录走。压缩的参数嵌在每个预设里，补丁改不到预设里的单独一项，只能整行重写预设：由脚本从钉住的 DSH 自带的预设生成，三个数只写在一处，CI 核对入库的补丁和重新生成的一样。《记忆》第 4.2 节怎么改、平台的模型入口怎么回上游的报错，不在这个任务里。

## 验收

- [x] 发行目录新增 `distribution/patches/90-presets.yml`：DSH 的 Web 组合自带的四个预设整行重写，`compaction-basic` 的配置是 `headroomTokens: 4096`、`thresholdRatio: 0.75`、`retainRatio: 0.05`，其余和上游的预设一样；由 `distribution/scripts/gen-presets-patch.mjs` 生成，`--check` 核对入库的和按钉住的 DSH 重新生成的一样，接进 `distribution` 工作流
- [x] 托管实例的 `presets.yml` 里三个预设带同样的参数，三个数只写在 `distribution/scripts/preset-rows.mjs`；镜像的冒烟核对生成的 `presets.yml` 和运行中实例实际登记的每个预设
- [x] 合成配置的基线更新：`dump-config.patched.yml` 只有四个预设行变了，`dump-config.upstream-rows.yml` 多了这四行的上游原样；设置锁定验证、品牌回归照旧通过
- [x] 行为检查 `distribution/tests/compaction-check.mjs`：假模型、上下文 32000、中文会话，压缩在 75% 上下开始、压完明显下降，接进 `distribution` 工作流
- [x] 发行目录的说明、接触面清单、《DSH 更新之后做什么》、更新日志跟着改
- [x] 开 PR，CI 全绿

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：开始
- 2026-12-02 claude：补丁与生成脚本、一致性检查、托管实例的预设与冒烟、行为检查、文档在分支上，本地提交，没有推送；本机 macOS 与 Linux 容器里跑过
- 2026-12-03 claude：开 PR #141
- 2026-12-03 claude：PR 上除代码扫描汇总外的检查都通过或照例跳过（含 CodeQL 两项分析）；代码扫描汇总因 GitHub 故障一直排队、没出结果，照产品负责人的意思先打勾，之后报了告警再修
- 2026-12-03 claude：PR #141 已合入
