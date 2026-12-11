# 算力与推理插件

`@jx/inference` 注册概览、监控、用量分析、计算资源、模型文件、推理服务、积分额度七个工作台。管理端通过 `jx.inferenceApi` 提供同源 Kun 接口；权限始终由平台控制。见[使用说明](../../docs/plugins/inference.md)。

页面共用工作台工具栏、`DataTable` 排序与分页、语义资源卡片、`Select`、中文 `DatePicker`、详情 `Drawer` 和双列表单。弹窗内选择器通过 `PortalContainerProvider` 挂到正确容器。刷新统一由外壳触发，并保留旧数据直到新读取完成。

- `views.tsx`：概览和监控；`charts.tsx`：SVG 时序面积图、悬停读数、显存预检构成。
- `compute.tsx`：节点与物理加速卡；`deployments.tsx`：部署列表、详情、实例、调度、事件日志与发起部署。
- `analysis.tsx`：模型文件、副本、加速卡占用和请求追踪；`usage.tsx`：用量、对账和 CSV；`limits.tsx`：积分策略。
- `ui.tsx` / `inference.css`：标准控件封装及语义样式。缺少采样或可选字段显示「—」或空态，不制造零值或补造采样。

```sh
pnpm --filter @jx/inference typecheck
pnpm --filter @jx/console exec vitest run admin/tests/inference.test.tsx admin/tests/inference-views.test.tsx
```

浏览器验收需覆盖七页、详情抽屉、双列表单内选择器、亮暗主题和真实元数据。已有推理部署的停止、扩缩、删除只能在授权窗口执行；界面重构验收只读检查生产实例。
