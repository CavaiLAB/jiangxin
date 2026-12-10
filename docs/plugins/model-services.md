# 模型服务

## 功能介绍

`@jx/model-services` 提供管理端「模型服务」页面。平台管理员维护上游连接、模型能力和开放范围，成员可以在工作区使用已开放给自己的模型。

## 如何使用

1. 在管理端打开「服务管理 → 模型服务」，点「添加供应商」，配置连接并选择模型。
2. 保存连接，按需点「同步账号模型」，在模型行点「配置」，填写能力、限额和开放范围。
3. 先用「测试调用」核对服务，再选「开放模型」。后续可在同一行下线模型。

工作空间成员可以打开「模型服务 → 试验场」，选择已向该空间开放的对话模型并继续多轮对话。推理通过工作区模型入口，沿用现有授权和用量记录。

## 代码位置

- 页面注册见 [plugins/model-services/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/model-services/src/index.ts)。
- 模型服务页面见 [plugins/model-services/src/model-page.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/model-services/src/model-page.tsx)。
