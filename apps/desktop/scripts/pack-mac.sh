#!/usr/bin/env bash
# 打一个 macOS arm64 的未签名本机构建（只出应用包，不出安装镜像；不签名、不公证、不发布）。
#
# 用法：
#   bash scripts/pack-mac.sh 2026.11.20-beta.1     注入产品版本号（不带 v）
#   bash scripts/pack-mac.sh v2026.11.20-beta.1    带 v 也收，会去掉
#   bash scripts/pack-mac.sh                       不注入：应用里显示「本地开发」
#
# 可选的环境变量：
#   JX_PACK_DISTRIBUTION_DIR   打进包里的发行目录，默认是 apps/desktop/runtime。
#                              要带着构建好的平台模型适配器（platform-models/adapter.mjs），见 scripts/build-model-adapter.js
#   JX_PACK_STATE_ROOT         写进包里的状态根目录（绝对路径），默认是 apps/desktop/.dev。
#                              要拷进「应用程序」长期用的本机构建，设成不依赖构建目录的位置，
#                              比如 ~/Library/Application Support/cn.jiangxin.agent.desktop.dev
#   JX_PACK_MOCK_MODEL=1       打开自带的假模型：应用启动时先起假模型，再把地址交给 DSH，
#                              不用另外开终端跑 tools/mock-model（已设 JX_MODEL_BASE_URL 时不起）
#   JX_PACK_PLATFORM_ISSUER    预置的平台地址：身份服务（OIDC 发行方）的地址，比如 https://id.example.com
#   JX_PACK_PLATFORM_GATEWAY   预置的平台地址：网关的源地址，比如 https://platform.example.com
#                              这两个要一起给，写进包里以后应用启动就认这个平台；都不给就不预置，
#                              应用里不显示登录入口（运行时还可以用 JX_DESKTOP_PLATFORM_* 给）
#   JX_PACK_PLATFORM_CLIENT_ID        可选：桌面端在平台上登记的客户端编号，缺省 jiangxin-desktop
#   JX_PACK_PLATFORM_LOOPBACK_PORTS   可选：登录回调用的本机候选端口，逗号分隔；不给就由系统分配
#
# 产物：release/mac-arm64/匠心工业智能体平台.app
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"
cd "$JX_DESKTOP_DIR"

VERSION="${1:-}"
VERSION="${VERSION#v}"

if [ -n "$VERSION" ]; then
  # 版本号不合规就不打。校验式在 src/version.js，和测试共用一份。
  if ! node -e "process.exit(require('./src/version').isProductVersion(process.argv[1]) ? 0 : 1)" "$VERSION"; then
    echo "pack-mac: 版本号必须是 YYYY.M.D、YYYY.M.D-N 或 YYYY.M.D-beta.N（月日不补零），现在是 $VERSION" >&2
    exit 1
  fi
fi

if [ ! -d node_modules/electron/dist ]; then
  node node_modules/electron/install.js
fi
# 打进包里的发行目录。默认是 runtime/：每次打包前从 distribution/ 同步并按锁文件重装，
# 保证和 Web 端是同一份。JX_PACK_SKIP_RUNTIME_SYNC=1 跳过同步（只在反复试打包、确认 distribution/ 没改过时用）。
PACK_DIST="${JX_PACK_DISTRIBUTION_DIR:-runtime}"
if [ -z "${JX_PACK_DISTRIBUTION_DIR:-}" ] && [ "${JX_PACK_SKIP_RUNTIME_SYNC:-}" != "1" ]; then
  bash scripts/install-runtime.sh
fi
if [ ! -d "$PACK_DIST/node_modules/@deepseek-ai/dsh" ]; then
  echo "pack-mac: $PACK_DIST 还没装好依赖" >&2
  exit 1
fi
# 启动前检查：DSH 版本、插件包、补丁、品牌包这一行。DSH 遇到版本对不上或找不到的插件只停用、不报错，
# 打进应用包以后就改不了了，所以打包前查，查不过不打。
if [ ! -f "$PACK_DIST/bin/jx-preflight.mjs" ]; then
  echo "pack-mac: $PACK_DIST 里没有 bin/jx-preflight.mjs，不是完整的发行目录（先跑 scripts/install-runtime.sh）" >&2
  exit 1
fi
node "$PACK_DIST/bin/jx-preflight.mjs" --dist "$PACK_DIST" --profile web
# 平台模式用的模型适配器（platform-models/adapter.mjs）跟着发行目录整个进包（scripts/after-pack.js）。
# 默认的 runtime/ 在上面同步时已经构建好；跳过同步时在这里重新构建一次，免得带进去的是旧的。
# 指定了别的发行目录时只查不建，没有就不打。
if [ -z "${JX_PACK_DISTRIBUTION_DIR:-}" ] && [ "${JX_PACK_SKIP_RUNTIME_SYNC:-}" = "1" ]; then
  node scripts/build-model-adapter.js "$PACK_DIST"
fi
if [ ! -f "$PACK_DIST/platform-models/adapter.mjs" ]; then
  echo "pack-mac: $PACK_DIST 里没有平台模型适配器 platform-models/adapter.mjs，先跑 node scripts/build-model-adapter.js ${PACK_DIST}" >&2
  exit 1
fi
bash scripts/make-icons.sh

# 这是本机构建：把状态根目录（默认 apps/desktop/.dev，JX_PACK_STATE_ROOT 可改）写进包里。
# 这样从访达双击启动时状态也落在这里，而不是系统默认位置。正式构建不会带这一项。
STATE_ROOT="${JX_PACK_STATE_ROOT:-$JX_DESKTOP_DEV_DIR}"
case "$STATE_ROOT" in
  /*) ;;
  *) echo "pack-mac: JX_PACK_STATE_ROOT 必须是绝对路径，现在是 $STATE_ROOT" >&2; exit 1 ;;
esac
EXTRA=(
  "--config.extraMetadata.jiangxin.channel=dev"
  "--config.extraMetadata.jiangxin.stateRoot=$STATE_ROOT"
)
if [ -n "$VERSION" ]; then
  # 产品版本号在打包时注入，界面上显示的版本取 app.getVersion()。
  EXTRA+=(--config.extraMetadata.version="$VERSION")
fi
if [ "${JX_PACK_MOCK_MODEL:-}" = "1" ]; then
  # 本机试用：应用自己起假模型。只在没设 JX_MODEL_BASE_URL 时起，见 src/mock-model.js。
  EXTRA+=("--config.extraMetadata.jiangxin.mockModel=true")
fi

# 预置的平台地址：写进包里（package.json 的 jiangxin.platform），应用启动时读，见 src/account/platform-config.js。
# 先用和运行时同一段代码校验一遍，写错了就不打。
if [ -n "${JX_PACK_PLATFORM_ISSUER:-}" ] || [ -n "${JX_PACK_PLATFORM_GATEWAY:-}" ]; then
  if ! PLATFORM_CHECK="$(node -e "
    const { resolvePlatformConfig } = require('./src/account/platform-config');
    const names = { issuer: 'JX_PACK_PLATFORM_ISSUER', gateway: 'JX_PACK_PLATFORM_GATEWAY', clientId: 'JX_PACK_PLATFORM_CLIENT_ID', loopbackPorts: 'JX_PACK_PLATFORM_LOOPBACK_PORTS' };
    try {
      const config = resolvePlatformConfig({ env: process.env, envNames: names, baked: undefined });
      console.log(config.issuer + ' ' + config.gateway);
    } catch (error) {
      console.log(error.message);
      process.exit(1);
    }
  ")"; then
    echo "pack-mac: 预置的平台地址不合法：${PLATFORM_CHECK}" >&2
    exit 1
  fi
  EXTRA+=(
    "--config.extraMetadata.jiangxin.platform.issuer=${JX_PACK_PLATFORM_ISSUER:-}"
    "--config.extraMetadata.jiangxin.platform.gateway=${JX_PACK_PLATFORM_GATEWAY:-}"
  )
  if [ -n "${JX_PACK_PLATFORM_CLIENT_ID:-}" ]; then
    EXTRA+=("--config.extraMetadata.jiangxin.platform.clientId=${JX_PACK_PLATFORM_CLIENT_ID}")
  fi
  if [ -n "${JX_PACK_PLATFORM_LOOPBACK_PORTS:-}" ]; then
    EXTRA+=("--config.extraMetadata.jiangxin.platform.loopbackPorts=${JX_PACK_PLATFORM_LOOPBACK_PORTS}")
  fi
  echo "pack-mac: 预置平台地址 ${PLATFORM_CHECK}"
fi

rm -rf release/mac-arm64
node_modules/.bin/electron-builder --mac --arm64 --dir --publish never "${EXTRA[@]}"

APP="release/mac-arm64/匠心工业智能体平台.app"
echo "pack-mac: 完成 $JX_DESKTOP_DIR/$APP"
echo "pack-mac: 版本 $(plutil -extract CFBundleShortVersionString raw "$APP/Contents/Info.plist")，bundle id $(plutil -extract CFBundleIdentifier raw "$APP/Contents/Info.plist")"
