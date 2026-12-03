## 做了什么

<!-- 改了什么、为什么。有任务编号的带上编号。 -->

## 怎么验证的

<!-- 贴实际跑过的命令和结果，输出的最后几行就够。 -->

## 没验证的

<!-- 哪些没跑、为什么；要别人在哪种环境里再验。没跑的不要写成跑过。 -->

## 自查

<!-- 不适用的项不勾。各项的说明见 CONTRIBUTING.md 的「提 PR 前自查」。 -->

- [ ] 仓库根：`pnpm install --frozen-lockfile && pnpm run check`
- [ ] 改了桌面壳：在 `apps/desktop/` 下 `npm test`
- [ ] 改了 shell 脚本：`node tools/check-shell-vars.mjs`；启动用的脚本在 `LANG=zh_CN.UTF-8` 下跑过
- [ ] 改了进发行目录的插件包（包括它们的 README）、`@jx/ui-kit` 或 `@jx/plugin-build`：跑了 `distribution/scripts/vendor-packages.sh`，tarball、`distribution/package.json`、`distribution/package-lock.json` 和生成的补丁一起提交
- [ ] 改了 `distribution/`：在 `distribution/` 下 `npm ci --ignore-scripts && node bin/jx-preflight.mjs`
- [ ] 改了任何钉住的版本或 Kun 的契约：跑了 `pnpm run versions:check`，`versions.json` 和 `docs/17-versions.md` 一起改了
- [ ] 改了根目录的 `README.md` 或 `docs/`：在 `website/` 下 `pnpm install --frozen-lockfile && pnpm build`
- [ ] 新增或变更插件时，已同步网站「插件」目录中的功能介绍、使用方法和源码链接
- [ ] 改了微信确认小程序：在 `plugins/auth-wechat/miniprogram/` 下 `node --test tests/*.test.cjs` 与 `node prepare.mjs --preview`
- [ ] 改了产品行为：在 `CHANGELOG.md` 的「未发布」下加了一条
- [ ] 没有密钥、内部地址、本机路径和用户名
