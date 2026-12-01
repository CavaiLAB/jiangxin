---
id: JX-WEB-008
title: 确认卡换成真的那条路：撤掉替身，走智能体主体与 MCP 路由
status: todo
stage: M2
area: WEB
wave: 8
priority: P2
type: feature
owner: ""
estimate: 3d
depends: [JX-WEB-004, JX-WEB-007]
refs:
  - docs/13-roadmap.md#2.1
  - docs/09-dsh-integration.md#8.3
updated: 2026-12-02
---

## 背景

用替身演示出来的只算演示可看，不算 M2 完成；M2 完成要等换成真的那条路，M1 做好以后替身撤掉（路线第 2.1 节）。智能体主体做好以后，平台一侧「服务代人提出」的调法留不留，延期，等里程碑 M1（DSH 与企业级平台的对接第 8.3 节）。

## 验收

- [ ] 实例里的 Agent 以智能体主体、带委托经 MCP 路由提出要人确认的事，不再经工作区服务代提
- [ ] Agent 起草一张单据，对话里出确认卡，人点了才落库，审计里看得到是谁确认的，对上 M2 的完成标志
- [ ] 「服务代人提出」的去留照那时的裁定处理

## 进度日志

- 2026-12-02 claude：创建任务
