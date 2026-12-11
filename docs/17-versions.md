# 版本矩阵

> 状态：2026-12-02 新写。哪个版本的匠心配哪个版本的 Kun 与 DSH，由 `jiangxin` 维护一张版本矩阵，见[协作约定](14-governance.md)第 7 节；这一篇就是那张表。机器读的一份在仓库根的 [`versions.json`](https://github.com/CavaiLAB/jiangxin/blob/main/versions.json)，表里的每个值都对着仓库里的文件核对过，CI 也核对，见第 3 节。

## 1 矩阵

| 匠心 | Kun（契约） | Kun（工作区服务构建） | DSH | Node | pnpm | Electron | .NET |
|---|---|---|---|---|---|---|---|
| 未发布（主干） | `dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0` | 主干提交 `dcc863ab7` | `0.2.2-rc.5` | 发行目录与前端工作区 `>=24.9.0`；文档站 `>=22.18.0`；托管实例镜像 `24` | 仓库根 `11.5.3`；文档站 `12.9.1` | `44.11.5` | 目标框架 `net10.0`；CI 的 SDK `10.0.x` |

匠心还没有发布过，表里只有主干这一行，写的是主干现在钉的版本。

下面两处版本彼此不一致，照现状写：

- **工作区服务使用 Kun 的已验签会话接口。** 契约取自主干提交 `dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0`。工作区服务钉在含有成员验签与连接器代发的后续主干提交。Kun 发布对应软件包后改为引用发布包。见[包与应用的去向](15-packages.md)第 2.1 节。
- **两个 pnpm 工作区的 pnpm 不是同一版。** 仓库根的前端工作区是 `11.5.3`，文档站是 `12.9.1`，各自写在自己的 `package.json` 里。

## 2 每一项从哪来

改版本只改「真正的来源」一列；「跟着写的地方」是别处写着的同一个值，核对时一起比。

| 项 | 现在的值 | 真正的来源 | 跟着写的地方 |
|---|---|---|---|
| Kun：契约来源 | `dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0` | `contracts/kun/source.json` 的 `tag`，由同步命令写入 | 生成的类型的文件头 |
| Kun：契约对应的提交 | `dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0` | `contracts/kun/source.json` 的 `commit` | 生成的类型的文件头 |
| Kun：工作区服务构建时用的提交 | `dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0` | `.github/workflows/workspace.yml` 里取 `CavaiLAB/kun` 那一步的 `ref` | `services/workspace/README.md` |
| DSH | `0.2.2-rc.5` | `distribution/package.json` 的 `@deepseek-ai/dsh` | `distribution/package-lock.json`；`pnpm-workspace.yaml` 的 catalog 里 `@deepseek-ai/dsh-*` 各项；`plugins/brand-theme`、`plugins/enterprise-workbench`、`examples/hello-plugin` 的 `engines.dsh`；`packages/ui-kit` 对 `@deepseek-ai/dsh-client-ui-primitives` 的对等依赖 |
| Node：发行目录（运行 DSH）要求的版本 | `>=24.9.0` | `distribution/package.json` 的 `engines.node` | 发行目录的锁文件里 DSH 自己声明的 `engines.node` |
| Node：前端工作区要求的版本 | `>=24.9.0` | 仓库根 `package.json` 的 `engines.node` | `apps/console/package.json` 的 `engines.node` |
| Node：文档站要求的版本 | `>=22.18.0` | `website/package.json` 的 `engines.node` | — |
| Node：托管实例镜像 | `24` | `apps/web/managed/Dockerfile` 的 `NODE_IMAGE`：镜像标签 `node:24-bookworm-slim`，没有钉摘要 | — |
| pnpm：仓库根的前端工作区 | `11.5.3` | 仓库根 `package.json` 的 `packageManager` | — |
| pnpm：文档站 | `12.9.1` | `website/package.json` 的 `packageManager` | — |
| Electron：桌面端 | `44.11.5` | `apps/desktop/package.json` 的 `electron` | `apps/desktop/package-lock.json` |
| .NET：工作区服务的目标框架 | `net10.0` | `services/workspace/Workspace.csproj` 的 `TargetFramework` | — |
| .NET：CI 构建工作区服务用的 SDK | `10.0.x` | `.github/workflows/workspace.yml` 的 `dotnet-version` | — |

不在矩阵里的：CI 装的 Node（装了 Node 的工作流都用大版本 24），CI 里 gitleaks 与 CodeQL 的版本，各个镜像的摘要，外联检查与沙箱桌面用的镜像。它们写在各自的工作流和镜像定义里。

## 3 怎么核对

- **本机。** 仓库根的 `pnpm run versions:check`，也是 `pnpm run check` 的第一步。脚本是 [`tools/check-versions.mjs`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/check-versions.mjs)，只用 Node 自带的模块，只读不改。它逐项比 `versions.json` 与真正的来源、跟着写的地方；看这一篇里写没写着每一项现在的值；再看 CI 工作流 `contracts` 的触发路径包含了它读的每个文件。有一处不一致就失败，并列出是哪一处。
- **CI。** `contracts` 工作流在改到这些文件的 PR 上跑这项核对，连同契约类型的核对和全量的类型检查。

## 4 升级其中一项时要动哪里

先改真正的来源，再改 `versions.json` 里那一项的 `value` 和这一篇的两张表，然后跑 `pnpm run versions:check`。各项另外要做的：

| 升级什么 | 要动哪里 |
|---|---|
| DSH | 照 [DSH 更新之后做什么](10-dsh-upgrade.md)第 5 节改各处，过第 6 节的检查。跟着写的那几处漏改了，核对会报出来；矩阵以外跟着 DSH 版本走的地方（源码、夹具、测试脚本、说明），由第 5 节说的核对脚本 `distribution/scripts/check-dsh-version.mjs` 逐处核对 |
| Kun 的契约 | 在仓库根运行 `pnpm --filter @jx/contracts sync:kun --kun <Kun 的检出目录> --tag <标签>`。使用未发布的 Kun 主干版本时传入 `--commit <完整提交 SHA>`。同步会更新来源记录并重新生成类型，详见 [contracts 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/contracts/README.md)。 |
| 工作区服务用的 Kun | 改 `.github/workflows/workspace.yml` 里的 `ref`，连同 `services/workspace/README.md` 里写的提交。构建见[工作区服务的说明](https://github.com/CavaiLAB/jiangxin/blob/main/services/workspace/README.md) |
| Node | 改对应的 `engines.node` 或镜像标签。发行目录的要求和 DSH 自己声明的比，升级 DSH 时它提高了要求，核对会报出来 |
| pnpm | 改对应 `package.json` 的 `packageManager`，在那个工作区里重跑 `pnpm install` 刷新锁文件 |
| Electron | 在 `apps/desktop/` 下改版本、刷新它的锁文件，照[桌面壳的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md)验证 |
| .NET | 改 `Workspace.csproj` 的目标框架与 `workspace.yml` 的 SDK 版本，构建见工作区服务的说明 |
