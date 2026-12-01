# 快速上手

> 状态：2026-12-02，在 macOS（Apple 芯片）上从干净的检出照做过一遍。

带刚拿到仓库的开发人员在本机起一个 Agent 工作区，看到示例插件，再做出自己的第一个插件。用本机假模型，不要模型密钥和 Docker；命令的等待一共三分钟上下，下载依赖另看网速。

## 1 准备与装依赖

要 macOS（Apple 芯片）或 Linux arm64（DSH 的原生模块只在这两种平台上核对过），Node 24.9 以上，pnpm（仓库钉的是 11.5.3），git、curl，约 3 GB 磁盘（依赖加下载缓存）。

```bash
git clone https://github.com/CavaiLAB/jiangxin.git && cd jiangxin
pnpm install --frozen-lockfile
(cd distribution && npm ci --ignore-scripts)
```

应该看到 pnpm 最后一行 `Done in …`，npm 打出 `added 676 packages`（发行目录里钉死版本的 DSH）。

## 2 起本机工作区，看到示例插件

```bash
pnpm run dev:plugin
```

应该看到「本机工作区起来了」和 `http://127.0.0.1:3280/?token=…`。用浏览器打开（令牌是访问凭据，不要外传），「预览版说明」点「继续」；点侧栏的「班次交接」，填一条、点「新增」，它出现在表格最上面。状态都在 `.dev/plugin-dev/` 下，不碰这台机器上别的 DSH。

## 3 改一处，看到变化

把 `examples/hello-plugin/src/client/locales.ts` 里的 `'title': '班次交接记录'` 改成别的字，然后：

```bash
pnpm --filter @jx/hello-plugin build
```

应该看到 `构建完成`。DSH 自己换上新的浏览器一半，开着的页面会关掉，再点「班次交接」，标题变了。宿主一半（`src/index.ts`、`src/host/`）和 `cordis.patch.yml` 改完要先停再起。看完用 `git checkout -- examples/hello-plugin` 把示例改回去，下一步从它复制。

## 4 从示例起自己的插件，加一个组件库的控件

```bash
pnpm run new:plugin -- shift-log --title 交接日志
pnpm --filter @jx/shift-log check
pnpm run dev:plugin:stop && pnpm run dev:plugin -- plugins/shift-log
```

应该看到生成了 `plugins/shift-log`（包名 `@jx/shift-log`；它顺带跑 `pnpm install`，要连得上 npm 源），检查跑完类型检查、3 个单测和构建；用新打出的地址打开，侧栏里是「交接日志」。

DSH 自带的控件直接用，没有的用 `@jx/ui-kit`。在 `plugins/shift-log/src/client/HandoverPage.tsx` 里，从 `@jx/ui-kit` 引入的那一串末尾加上 `Textarea`，把「交接事项」那个 `<Input` 换成 `<Textarea rows={3}`，再跑一次上面的 `check`。应该看到检查通过；再点「交接日志」，交接事项成了多行的框。

## 5 提交前要过什么

```bash
pnpm run check
```

应该看到全工作区的类型检查、单测和构建都过，PR 上 CI 跑的是同样几步。改了 shell 脚本再跑 `node tools/check-shell-vars.mjs`，改了文档再在 `website/` 下 `pnpm install --frozen-lockfile && pnpm build`。提交带上 `pnpm-lock.yaml`，走分支和 PR，见[协作约定](14-governance.md)。用完 `pnpm run dev:plugin:stop`。

## 6 接下来读什么

[示例插件的说明](https://github.com/CavaiLAB/jiangxin/blob/main/examples/hello-plugin/README.md)（每个文件是干什么的）、[插件开发脚本的说明](https://github.com/CavaiLAB/jiangxin/blob/main/tools/plugin-dev/README.md)（端口、日志、装载失败去哪看），然后是[在平台上做开发](11-development.md)、[一切皆插件](05-plugin-model.md)、[设计规范](16-design.md)、[界面包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)、[企业插件样板的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/README.md)（带筛选、抽屉和导出的完整样板，也讲了插件的两种装法）。
