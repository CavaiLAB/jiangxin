# 参与

本仓库放匠心工业智能体平台的产品代码和平台的文档。企业级框架的代码在 [Kun 的仓库](https://github.com/CavaiLAB/kun)，去那边提 PR，按那边的 `AGENTS.md` 办。

## 先读什么

1. [协作约定](docs/14-governance.md)：两个仓库怎么分工、分支与合并、方向怎么定、文档怎么写、质量门禁、公开的仓库里不放什么。
2. [快速上手](docs/18-quickstart.md)：在本机起装好示例插件的工作区，再从示例做出自己的插件。第一次上手先走一遍。
3. [在平台上做开发](docs/11-development.md)：能在哪几层做东西，各从哪里开始。
4. [AGENTS.md](AGENTS.md)：仓库给编码代理的规矩，人也照这一份办。产品代码的目录、DSH 钉版本不改源码、发行目录怎么更新、shell 脚本的写法、文档站的约束，都在里面。
5. 要改的那个目录自己的 README。各目录的入口见[主页](README.md)的「现状」。
6. [任务看板](pm/README.md)：要做的事在 `pm/tasks/`，一个任务一个文件；认领、改状态用 `tools/pm.py`。

## 分支与合并

照[协作约定](docs/14-governance.md)第 2 节：

- `main` 是主干，受保护，不直接推送。
- 改动走分支和 PR，CI 通过、至少一人复核以后合入。谁复核、谁发话合并，见协作约定第 2 节。
- 提交信息写清改了什么、为什么；有任务编号的带上编号，写在标题末尾，比如 `[JX-ADM-003]`。开 PR 时把任务置 `review`，合入以后置 `done`。
- 分支名以自己的前缀开头，后面写做什么，例如 `<前缀>/<做什么>`。
- 提交的作者写清是谁做的。作者用每次提交的环境变量或仓库级的配置给，不为此改全局的 git 配置。
- 用编码代理干活时，代理写的日志和提交要写明是哪个代理：提交信息末尾加一行 `Co-Authored-By:`，见协作约定第 9 节。
- 改了产品行为的 PR，在 [CHANGELOG.md](CHANGELOG.md) 的「未发布」下对应的分组里加一条，写法见那个文件的开头。

几方合作做一件活时（任务单、实施、独立验收、退回与尾巴、几路并行），现在的做法见[协作约定](docs/14-governance.md)第 9 节。

## 提 PR 前自查

按改了什么挑对应的行。命令在仓库根执行，写了目录的在那个目录下执行。

| 改了什么 | 跑什么 |
|---|---|
| 所有 PR | `pnpm install --frozen-lockfile && pnpm run check`：先核对版本矩阵，再跑前端工作区全部包的类型检查、单测与构建。根目录 `README.md` 开头的定位句也在这里核对，认证页的单测要它和页面上的一字不差 |
| 桌面壳（`apps/desktop/`） | 在 `apps/desktop/` 下 `npm test`，不需要先装依赖；覆盖率阈值在仓库根跑 `node tools/check-coverage.mjs --group desktop`。准备好随包的 `runtime/` 以后可以再跑不开窗口的冒烟 `npm run smoke`；平台模式的冒烟 `npm run smoke:platform`（要先装好 Electron）查平台的模型走得通、只能使用平台开放的模型，见[桌面壳的说明](apps/desktop/README.md#验证) |
| shell 脚本 | `node tools/check-shell-vars.mjs`；启动用的脚本再在 `LANG=zh_CN.UTF-8` 下跑一遍 |
| 示例插件（`examples/`）或插件开发脚本（`tools/plugin-dev/`） | 改了 `workspace.sh`：在 `LANG=zh_CN.UTF-8` 和 `LANG=C` 下各跑一次 `pnpm run dev:plugin` 与 `pnpm run dev:plugin:stop`。改了示例或 `new-plugin.mjs`：`pnpm run new:plugin -- <名字>` 生成一个，`pnpm --filter @jx/<名字> check` 能过，再删掉生成的目录、还原 `pnpm-lock.yaml`。见[插件开发脚本的说明](tools/plugin-dev/README.md) |
| 进发行目录的插件包（`plugins/brand-theme/`、`plugins/enterprise-workbench/`，包括它们的 README）、`packages/ui-kit/`、`packages/plugin-build/` | `distribution/scripts/vendor-packages.sh`（要联网），把 `distribution/vendor/` 下的 tarball、`distribution/package.json`、`distribution/package-lock.json` 和它生成的 `distribution/patches/70-*.yml`、`80-*.yml` 一起提交。生成的补丁不要手改。见[发行目录的说明](distribution/README.md#插件包怎么装进来)。提交前用 `node distribution/scripts/check-vendor.mjs` 核对产物和源码对得上，CI 的 `vendor` 工作流也跑它 |
| 发行目录（`distribution/`） | 在 `distribution/` 下 `npm ci --ignore-scripts`，然后 `node bin/jx-preflight.mjs`；改了 `patches/` 或换了 DSH 版本，再跑 `node distribution/tests/dump-config-baseline.mjs` 和 `node distribution/tests/settings-lock.mjs --check`，基线和其余几项见[发行目录的说明](distribution/README.md)的「基线」；`patches/90-presets.yml` 不手改，由 `node distribution/scripts/gen-presets-patch.mjs` 生成，`--check` 核对。这两项连同 `node distribution/scripts/check-dsh-version.mjs`、`node distribution/scripts/gen-presets-patch.mjs --check` 和自动压缩的行为检查 `node distribution/tests/compaction-check.mjs`，CI 的 `distribution` 工作流也跑 |
| 任何钉住的版本（Kun、DSH、Node、pnpm、Electron、.NET），或收进来的 Kun 契约 | `pnpm run versions:check`；版本矩阵 `versions.json` 和[说明](docs/17-versions.md)一起改。换 Kun 的契约照 [contracts 的说明](contracts/README.md)同步，`pnpm --filter @jx/contracts test` 核对生成的类型。这两项都在 `pnpm run check` 里。换 DSH 时再跑 `node distribution/scripts/check-dsh-version.mjs`，它核矩阵以外跟着版本走的地方 |
| 有单测的包 | `node tools/check-coverage.mjs --group frontend`（桌面壳是 `--group desktop`）。低于阈值就补测试；确实要降的，改 `tools/coverage-thresholds.json`，在 PR 里写明原因 |
| 依赖：根 pnpm 工作区、`distribution/` 或 `apps/desktop/` 的 `package.json` 与锁文件，或根上的 `pnpm-workspace.yaml` | 在仓库根 `pnpm install --frozen-lockfile` 以后跑 `node tools/check-licenses.mjs`：进产品的包许可不在白名单里、也不在哪一族例外里就失败，开发用的只提示。不通过就换掉这个依赖；确实要用的，在 `tools/license-allowlist.json` 的 `exceptions` 里按包名族加一条，写明理由。CI 的 `licenses` 工作流也跑它 |
| 发行目录的启动器、补丁或依赖，或者 `tests/egress/` | 外联检查：`tests/egress/build-images.sh`，`tests/egress/run.sh`，再 `node tests/egress/baseline.mjs` 和基线比（要 Docker），见[外联检查的说明](tests/egress/README.md) |
| 根目录的 `README.md` 或 `docs/` | 在 `website/` 下 `pnpm install --frozen-lockfile && pnpm build`：死链、失效的锚点、画不出来的图都会让它失败 |
| `website/scripts/` | 在 `website/` 下 `pnpm test` 与 `pnpm typecheck` |
| 任务文件（`pm/tasks/`）或看板脚本（`tools/pm.py`、`pm/_template.html`） | `python3 tools/pm.py validate`；要看看板，`python3 tools/pm.py build` 以后打开 `pm/index.html`（生成物不进 git） |
| 托管实例（`apps/web/managed/`） | 在仓库根 `docker build -f apps/web/managed/Dockerfile -t <标签> .`，再照 `.github/workflows/workspace.yml` 的 `runtime` 那一节，在镜像里跑 `apps/web/managed/smoke.mjs`（要 Docker） |
| 微信确认小程序（`plugins/auth-wechat/miniprogram/`） | 在那个目录下 `node --test tests/*.test.cjs` 与 `node prepare.mjs --preview` |
| 改了产品行为 | 在 `CHANGELOG.md` 的「未发布」下对应的分组里加一条 |
| 所有 PR | 没有密钥、内部地址、本机路径和用户名，见[协作约定](docs/14-governance.md)第 11 节 |

CI 跑哪几项、哪些只在本机跑，见 [AGENTS.md](AGENTS.md) 的「产品的代码」。PR 的描述照 [PR 模板](.github/pull_request_template.md)写：做了什么，怎么验证的（贴命令和结果），没验证的。
