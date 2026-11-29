# 匠心管理端

单机版和集群版共用 Web 管理端，从网关同源的 `/admin/` 进入。多人可以同时使用管理端，Kun 按各自的身份校验管理权限。管理端运行只需网关和平台提供相应服务，可以独立于托管工作区部署。认证页由 Kun 身份服务托管。登录完成后返回管理端，刷新时重新读取网关会话。退出会清除网关会话，并按站点配置结束身份服务会话。

## 模型服务

1. 点「添加供应商」，选择预设厂商或自定义兼容服务，填写地址及凭据引用。
2. 连接匹配部署批准的出口后，点「同步账号模型」读取账号可见的 ID。「全部模型」同时展示 Models.dev 参考目录，平台按供应商封装查询并在目录源离线时使用缓存。
3. 点模型行的「配置」打开抽屉，选择输入输出模态、Token 限制、能力和租户范围。供应商专属模型也可以手动输入 ID。保存后模型处于未开放状态。
4. 在行操作中选择「测试调用」发送一次简短的对话或嵌入请求。选择「开放模型」后，对应租户才能在工作区使用。移除模型前先下线。

读写使用 Kun 的同源管理会话和防伪头。供应商图标来自 Lobe Icons，授权文件随静态资源分发。弹窗、表格、选择器、页签和操作菜单复用 `@jx/ui-kit/standalone`。接口与出口配置见 [Kun 模型服务管理面](https://github.com/CavaiLAB/kun/blob/main/src/Kun.ModelGateway/README.md)。

## 构建与托管

```sh
pnpm --dir packages/ui-kit install --frozen-lockfile
pnpm --dir apps/console install --frozen-lockfile
pnpm --dir apps/console check
```

本机可用 [Compose 预览](../web/local/README.md#预览本机构建的管理端)，通过已有管理端域名和真实 Kun 会话查看本机构建。

把 `apps/console/dist/` 的内容放进网关外壳静态目录的 `admin/` 子目录。让入口 `/admin/` 内部转到 `/admin/index.html`，将 `/admin` 重定向到 `/admin/`。网关的 `/auth`、`/api` 和 `/app-config.json` 保持同源；可在站点的 `app-config.json` 设置同源 `endSessionPath`。启用 Kun 的模型组件，管理接口前缀 `/api/model-gateway/` 走运营受众。

管理端是纯浏览器 Cordis 应用，模型页在 `src/model-page.tsx` 登记。页面通过传入的 API 和目录状态读写平台，可以在其他页面宿主复用。租户与成员、角色授权、托管实例里的插件下发，以及 DSH 右侧页签的适配仍在规划中。
