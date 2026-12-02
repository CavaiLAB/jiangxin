# @jx/dev-tasks

> 由 `pnpm run new:plugin` 从 `examples/hello-plugin` 复制而来。页面和接口还是示例的班次交接，照下面的说明改成自己的。

快速上手用的示例插件：侧栏里多一个「班次交接」入口，点开是一页班次交接记录，可以新增一条。记录由插件自己的后端接口提供，放在内存里，DSH 重启就回到初始的三条；数据和人名都是示例。

它是一个 DSH 的插件，分两半：宿主一半跑在 DSH 的 Node 进程里，提供接口；浏览器一半跑在 DSH 的客户端里，挂侧栏入口和页面。两半都是 Cordis 插件。这个包不进发行目录，也不打进产品；照着它写插件，步骤见[快速上手](../../docs/18-quickstart.md)。

## 跑起来

在仓库根目录：

```bash
pnpm run dev:plugin -- plugins/dev-tasks
```

它构建这个包，装进 `.dev/plugin-dev/` 下一个本机 DSH 实例的配置档，用本机假模型起 Web 端，打印访问地址。状态都在那个目录里，不碰这台机器上别的 DSH。停是 `pnpm run dev:plugin:stop`。脚本做了什么，见 [`tools/plugin-dev/README.md`](../../tools/plugin-dev/README.md)。照[快速上手](../../docs/18-quickstart.md)从头走一遍，命令的等待一共三分钟上下，第一次下载依赖另看网速。

改了浏览器一半（`src/client/`），在这个目录里 `pnpm run build`：DSH 自己换上新的，正开着的页面会关掉，再点侧栏入口就是新的（刷新浏览器也行）。改了宿主一半或 `cordis.patch.yml`，要先停再起。

## 每个文件是干什么的

| 文件 | 作用 |
|---|---|
| `package.json` | 包的说明。`main` 指宿主一半，`exports["./client"]` 指浏览器一半；`dsh.bundle.patch` 指补丁；`dsh.client` 声明有浏览器一半、要等哪些包的服务；`engines.dsh` 钉死 DSH 的版本，对不上 DSH 就不装 |
| `cordis.patch.yml` | 补丁：往 DSH 的插件组合里插一行 `jx-dev-tasks`，带上这一行的配置 |
| `locale/zh.json`、`locale/en.json` | DSH「插件」页上显示的名称和说明 |
| `src/shared/protocol.ts` | 两半共用的约定：接口地址、数据的类型、文字的长度上限。只有类型和常量 |
| `src/index.ts` | 宿主一半：配置的结构 `Config`，`apply` 里注册接口 `GET`/`POST /api/jx-dev-tasks/handovers` |
| `src/host/store.ts` | 内存里的记录：初始的三条、校验新记录、列出与新增。不依赖 DSH |
| `src/client/index.tsx` | 浏览器一半：注册词典，挂侧栏入口（插槽 `sidebar.panellist`）和页面（插槽 `main`），封装调接口的两个函数交给页面 |
| `src/client/HandoverPage.tsx` | 页面：表单加数据表格。按钮、输入框是 DSH 自带的，表单排版、单选组、表格、提示条是 `@jx/ui-kit` 的 |
| `src/client/HandoverPage.module.css` | 页面的版式。颜色、圆角只用 DSH 的 `--dsw-*` 变量 |
| `src/client/locales.ts` | 页面上的文字，中文、英文各一份 |
| `tests/store.test.ts` | 单测：接口路径合 DSH 的规矩，新记录的校验，列出与新增 |
| `tsconfig.host.json`、`tsconfig.client.json` | 两半各一份类型检查的配置：宿主一半是 Node 环境，浏览器一半是 DOM 环境 |

## 检查

```bash
pnpm --filter @jx/dev-tasks check
```

依次是类型检查、单测和构建。仓库根目录的 `pnpm run check` 也包括它。构建用 `@jx/plugin-build` 的 `jx-dsh-plugin-build`，产物在 `lib/`（不入库）。

## 要知道的几条

- **两种装法。** 这里用的是开发时的装法：`dsh plugin --profile <名字> add <目录>`，记成链接，插件出现在「插件」页、可以关掉。正式发行的插件从 tarball 装进发行目录、用 `--patch` 挂上，用户关不掉。两种的差别见[企业插件样板的说明](../../plugins/enterprise-workbench/README.md)的「两种装法」与[发行目录的说明](../../distribution/README.md)的「插件包怎么装进来」。
- **后端接口。** 用的是 DSH 的精确路径 HTTP 路由，自带登录校验，只有实例的主人能访问。另外两种写法现在为什么不行，见企业插件样板的说明的「宿主接口的三条路」。
- **组件拿不到插件上下文。** 页面要调接口，函数在注册插槽时通过 `inject` 交进去（`src/client/index.tsx`）。
- **界面。** DSH 自带的控件先用 DSH 的，没有的用 `@jx/ui-kit`；页面根元素带 `jx-surface` 类名。规矩见[界面包的说明](../../packages/ui-kit/README.md)与[设计规范](../../docs/16-design.md)。
- **社区通行布局的插件。** 只有技能、MCP 服务声明这类不带代码的插件，不用照这个示例写，导入办法见 [`examples/plugins/`](../../examples/plugins/README.md)。
- **给 Agent 用的工具。** 现有的企业插件样板里没有这种做法，这个示例也没有加。DSH 的插件还能挂在哪些接缝上，见[核对过的 DSH 事实](../../distribution/docs/dsh-facts.md)的「可以挂东西的接缝」。
- **版本。** 对着发行目录里钉死的 DSH（`0.2.2-rc.5`）写；DSH 的包都是开发依赖，只为类型。
