# 算力与推理

## 功能介绍

@jx/inference 在匠心管理端提供计算资源、监控、用量分析、模型文件和推理服务管理。可见页面与允许操作由 Kun 的权限点决定。

## 如何使用

1. 在管理端的「智能中心」中展开「算力与推理」，选择已登记的推理上游。
2. 在「计算资源」查看节点与加速卡，点选卡片后可查看推理实例和外部进程的占用情况。在「监控」选择时间范围，查看延迟、并发、显存与请求分布。
3. 在「推理服务」发起部署，选择模型、推理模板和加速卡，确认显存评估，再提交部署。
4. 部署就绪后，点「发布到模型目录」。候选模型会出现在「模型服务」，可按业务需要配置并开放。
5. 在「模型文件」下载模型或登记节点目录，点「查看副本」核对节点和登记状态。在「用量分析」选中一条请求查看追踪。

## 代码位置

- 页面注册见 [plugins/inference/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/index.tsx)。
- 推理服务见 [plugins/inference/src/deployments.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/deployments.tsx)。
- 模型文件、调度分析及请求追踪见 [plugins/inference/src/analysis.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/analysis.tsx)。
