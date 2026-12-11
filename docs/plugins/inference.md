# 算力与推理

## 功能介绍

@jx/inference 在匠心管理端提供概览、监控、用量分析、计算资源、模型文件、推理服务与积分额度七个工作台。可见页面与允许操作由 Kun 的权限点决定。

## 如何使用

1. 在管理端打开「算力与推理」，选择已登记的推理上游。
2. 在「概览」查看节点、加速卡、显存、服务态势与黄金信号；在「计算资源」切换节点和物理加速卡，打开详情抽屉查看实例限额和外部进程。在「监控」选择时间和部署，通过时序面积图查看延迟、并发、显存与请求分布，悬停查看采样。
3. 在「推理服务」发起部署，选择模型、推理模板和加速卡，确认显存评估，再提交部署。
4. 部署就绪后，点「发布到模型目录」。候选模型会出现在「模型服务」，可按业务需要配置并开放。
5. 在「模型文件」按来源搜索并切换列表或卡片，下载模型或登记节点目录，点「查看副本」打开节点进度抽屉。
6. 在「用量分析」通过中文日历选择日期，按模型、工作空间或成员汇总，切换部署对账；可导出 CSV，打开请求追踪查看阶段耗时和积分。
7. 在「积分额度」按范围检索规则，通过「配置额度」弹窗设置策略。平台封顶和租户内分配遵循各自权限。

## 代码位置

- 页面注册见 [plugins/inference/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/index.tsx)。
- 推理服务见 [plugins/inference/src/deployments.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/deployments.tsx)。
- 模型文件、调度分析及请求追踪见 [plugins/inference/src/analysis.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/inference/src/analysis.tsx)。
