# 快速上手

> 状态：2026-12-02，在 macOS（Apple 芯片）上从干净的检出照做过一遍。

在本机起 Agent 工作区，看示例插件，做自己的插件；用假模型，不要密钥和 Docker。

## 1 装依赖，起本机工作区

要 macOS（Apple 芯片）或 Linux arm64、Node 24.9 以上、pnpm 11.5.3、约 3 GB 磁盘。

```bash
git clone https://github.com/CavaiLAB/jiangxin.git && cd jiangxin
pnpm install --frozen-lockfile
(cd distribution && npm ci --ignore-scripts)
pnpm run dev:plugin
```

应该看到 pnpm 打出 `Done in …`、npm 打出 `added 676 packages`，最后是「本机工作区起来了」和带令牌的地址（不要外传）。打开它，「预览版说明」点「继续」，点侧栏的「班次交接」，填一条、点「新增」，它出现在表格最上面。

## 2 改一处，看到变化

改掉 `examples/hello-plugin/src/client/locales.ts` 里的 `'title': '班次交接记录'`，再构建：

```bash
pnpm --filter @jx/hello-plugin build
```

应该看到 `构建完成`；开着的页面会关掉，再点「班次交接」，标题变了。看完改回去：`git checkout -- examples/hello-plugin`。

## 3 从示例起自己的插件，加一个组件库的控件

```bash
pnpm run new:plugin -- shift-log --title 交接日志
pnpm --filter @jx/shift-log check
pnpm run dev:plugin:stop && pnpm run dev:plugin -- plugins/shift-log
```

应该看到生成了 `plugins/shift-log`（会跑一次 `pnpm install`，要连得上 npm 源），检查过了；用新打出的地址打开，侧栏里是「交接日志」。

再在 `plugins/shift-log/src/client/HandoverPage.tsx` 里从 `@jx/ui-kit` 多引入 `Textarea`，把「交接事项」的 `<Input` 换成 `<Textarea rows={3}`，再跑一次 `check`。应该看到检查通过，再点「交接日志」，交接事项成了多行的框。

## 4 提交前要过什么，接下来读什么

提交新插件时，在[插件目录](plugins/index.md)加上它的独立页面，说明功能、操作入口和源码位置。[登记步骤](https://github.com/CavaiLAB/jiangxin/blob/main/website/README.md#插件目录)

```bash
pnpm run check
```

应该看到全部通过，PR 上 CI 跑同样几步。改了文档再在 `website/` 下 `pnpm install --frozen-lockfile && pnpm build`，改了 shell 脚本跑 `node tools/check-shell-vars.mjs`；提交带上 `pnpm-lock.yaml`。用完 `pnpm run dev:plugin:stop`。

接下来读[示例插件](https://github.com/CavaiLAB/jiangxin/blob/main/examples/hello-plugin/README.md)与[插件开发脚本](https://github.com/CavaiLAB/jiangxin/blob/main/tools/plugin-dev/README.md)的说明，然后是[在平台上做开发](11-development.md)、[一切皆插件](05-plugin-model.md)、[设计规范](16-design.md)、[界面包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)、[企业插件样板的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/README.md)。
