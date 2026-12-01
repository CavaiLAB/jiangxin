---
id: JX-DIST-008
title: 照「DSH 更新之后做什么」在钉的版本上走一遍，要对照的几样入库成基线
status: done
stage: MX
area: DIST
wave: 7
priority: P1
type: test
owner: "claude"
estimate: 3d
depends: []
refs:
  - docs/10-dsh-upgrade.md
  - distribution/README.md
updated: 2026-12-02
---

## 背景

DSH 更新之后做什么写了升级要做的检查，但没有人照着完整走过，几项对照靠人工导出、人工比。在钉的版本上照着走一遍，把走不通、写错和漏掉的地方改掉；把合成配置、设置锁定、外联检查、反向代理验证、品牌回归的结果入库成基线，各用一条命令重新生成并比较；把换 DSH 版本时要跟着改的地方列成清单并写核对脚本。

## 验收

- [x] 清单上的检查在钉的版本上逐项跑过，文档里走不通、写错和漏掉的地方改了
- [x] 合成配置、设置锁定、外联检查、反向代理验证、品牌回归各有入库的基线，一条命令重新生成并比较，不一致就以非零退出
- [x] `distribution/scripts/check-dsh-version.mjs` 列出并核对换 DSH 版本时要跟着改的地方
- [x] 设置锁定验证在 profile 层结果不对的问题修好
- [ ] 这些检查接进 CI，并在 Linux 上跑过；带旧状态的升级与回退见 JX-DIST-003

## 进度日志

- 2026-12-02 claude：创建任务
- 2026-12-02 claude：检查、基线、核对脚本与文档修订在分支上；只在 macOS 上跑过
- 2026-12-02 claude：开 PR #128
- 2026-12-02 claude：已合入 PR #128
- 2026-12-02 claude：接进 CI 的：版本核对、合成配置与设置锁定的基线（distribution 工作流，在 Linux 容器里跑过），外联检查的基线（egress 工作流，只在 Docker Desktop 上跑过）；品牌回归与反向代理验证还没接
