# 匠心管理端

单机版和集群版共用 Web 管理端，从网关同源的 `/admin/` 进入。多人可以同时使用管理端，Kun 按各自的身份校验管理权限。管理端运行只需网关和平台提供相应服务，可以独立于托管工作区部署。认证页由 Kun 身份服务托管。登录完成后返回管理端，刷新时重新读取网关会话。退出会清除网关会话，并按站点配置结束身份服务会话。

## 模型服务

1. 切到「上游服务」，选择「添加上游」。填写显示名称、编号、OpenAI 兼容或 GPUStack 接口的基础地址，以及可选的平台凭据引用。
2. 部署方评审上游编号、服务类型、地址和凭据引用。表单会标出待评审的更改和当前生效的出口。
3. 选择「检测并同步」，确认后获取上游的实际连接状态和模型 ID。同步结果只供管理员选用。
4. 在「模型目录」添加模型，设置逻辑名、上游模型 ID、用途、容量和开放租户。新模型默认为下线，在点「上线」后出现在相应租户的可选目录里。已上线模型可随时下线；编辑开放范围后立即生效。

所有管理读写经 Kun 判权。浏览器使用同源 HttpOnly 会话，每次写入先取防伪头。普通用户的目录只显示获准的模型信息。上游凭据以引用登记，原值由部署方存入密钥存储。接口和出口配置见 [Kun 模型服务管理面](https://github.com/CavaiLAB/kun/blob/main/src/Kun.ModelGateway/README.md)。

模型页从 `@jx/ui-kit/standalone` 复用表格、页签、弹窗、选择器、操作菜单和表单控件。点目录中的名称可查看对应模型或上游的详情。上游模型 ID 可以从已发现的列表选择，也可以手动输入。页面的浅色、深色与键盘焦点样式跟随共享主题。

## 构建与托管

```sh
pnpm --dir packages/ui-kit install --frozen-lockfile
pnpm --dir apps/console install --frozen-lockfile
pnpm --dir apps/console check
```

本机可用 [Compose 预览](../web/local/README.md#预览本机构建的管理端)，通过已有管理端域名和真实 Kun 会话查看本机构建。

把 `apps/console/dist/` 的内容放进网关外壳静态目录的 `admin/` 子目录。让入口 `/admin/` 内部转到 `/admin/index.html`，将 `/admin` 重定向到 `/admin/`。网关的 `/auth`、`/api` 和 `/app-config.json` 保持同源；可在站点的 `app-config.json` 设置同源 `endSessionPath`。启用 Kun 的模型组件，管理接口前缀 `/api/model-gateway/` 走运营受众。

管理端是纯浏览器 Cordis 应用，模型页在 `src/model-page.tsx` 登记。页面通过传入的 API 和目录状态读写平台，可以在其他页面宿主复用。租户与成员、角色授权、托管实例里的插件下发，以及 DSH 右侧页签的适配仍在规划中。
