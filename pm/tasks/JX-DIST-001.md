---
id: JX-DIST-001
title: 发行目录：钉死版本的 DSH、插件包打包件、配置补丁、启动器与启动前检查
status: done
stage: MX
area: DIST
wave: 7
priority: P1
type: infra
owner: ""
estimate: 5d
depends: []
refs:
  - distribution/README.md
  - docs/10-dsh-upgrade.md#2
  - docs/09-dsh-integration.md#5.2
updated: 2026-12-02
---

## 背景

Web 端与桌面端共用的发行目录：DSH 钉在 `0.2.2-rc.5`，插件包以打包件装入，配置补丁按文件名叠加，启动器 `bin/jx-dsh` 每次启动前跑启动前检查。补登，方便以后追溯。

## 验收

- [x] `npm ci --ignore-scripts` 以后 `node bin/jx-preflight.mjs` 能过
- [x] 模型地址由环境变量给、界面上改不动；往上游发数据的功能关掉，外联检查核对过
- [x] 插件包经 `distribution/scripts/vendor-packages.sh` 重新打包，生成的补丁不手改

## 进度日志

- 2026-12-02 claude：补登已完成的工作：发行目录随 PR #59 合入，之后随各插件包的改动更新；完成
