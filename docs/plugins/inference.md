# 算力与推理

## 功能介绍

@jx/inference 在匠心管理端提供推理节点和加速卡概览、监控、用量分析及推理服务管理。可见页面与允许操作由 Kun 的权限点决定。

## 如何使用

1. 在管理端的「模型与智能体」中展开「算力与推理」，选择已登记的推理上游。
2. 在「计算资源」查看节点和加速卡。在「监控」选择时间范围，查看延迟、并发、显存与请求分布。
3. 在「推理服务」发起部署，选择模型、推理模板和加速卡，确认显存评估，再提交部署。
4. 部署就绪后，点「发布到模型目录」。候选模型会出现在「模型服务」，可按业务需要配置并开放。

## 代码位置

- 页面注册见 [plugins/inference/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/index.tsx)。
- 推理服务见 [plugins/inference/src/deployments.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/deployments.tsx)。
