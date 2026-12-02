'use strict';

/**
 * 桌面端的 DSH 用哪里的模型。拉起 DSH 之前定下来，一次运行里不变。不依赖 Electron。
 *
 *   - base-url：设了 JX_MODEL_BASE_URL。直连那个地址，走发行目录补丁 10 配的路由（和以前一样）。
 *   - platform：没设 JX_MODEL_BASE_URL，配置了平台地址（src/account/platform-config.js 解析得出平台）。
 *     用平台开放给这个人的模型：壳起本机模型中转（src/model-broker.js），DSH 里装平台模型适配器，
 *     停掉 DSH 自己的模型路由、默认模型和设置里的「模型」页这三行。不起假模型。
 *   - mock：两样都没有。和以前一样：补丁 10 的缺省地址，或者自带的假模型（src/mock-model.js）。
 *
 * 打包的应用里预置了平台地址时，不认 JX_MODEL_BASE_URL：给了也当没给，不传给 DSH，壳在日志里记一行。
 * 开发启动（没打包）和没有预置平台地址的打包应用照旧认它。
 *
 * 平台模型适配器只有一份源码：apps/web/managed/adapter.mjs，托管实例也用它。桌面端在 runtime:install 时
 * 把它构建进发行目录（scripts/build-model-adapter.js），产物不进 git。
 */

const fs = require('node:fs');
const path = require('node:path');

/** 平台模型适配器在发行目录里的位置。从这里往上找得到发行目录的 node_modules。 */
const MODEL_ADAPTER_PATH = path.join('platform-models', 'adapter.mjs');

/** 适配器那一行的编号：和托管实例的补丁（apps/web/managed/host.yml）是同一行。 */
const MODEL_ADAPTER_ROW = 'jx-workspace-models';

/** 平台模式下停掉的三行：DSH 自己的模型路由、默认模型、设置里的「模型」页。别的行这里不动。 */
const PLATFORM_DISABLED_ROWS = Object.freeze(['llm-pi-ai', 'agent-default-model', 'ui-settings-models']);

/** 只由壳给 DSH 的两个变量：中转的地址、票据文件的路径。父环境里的同名变量一律不传。 */
const BROKER_ENV = Object.freeze({ url: 'JX_MODEL_BROKER', ticketFile: 'JX_MODEL_TICKET_FILE' });

/** 票据文件的名字，放在状态目录的 run/ 下。 */
const TICKET_FILE_NAME = 'model-ticket';

/**
 * @typedef {'base-url' | 'platform' | 'mock'} ModelMode
 */

/**
 * 环境里给了 JX_MODEL_BASE_URL 没有。空白等于没给。
 * @param {string | undefined} modelBaseUrl
 * @returns {boolean}
 */
function givesModelBaseUrl(modelBaseUrl) {
  return modelBaseUrl !== undefined && modelBaseUrl.trim() !== '';
}

/**
 * @param {object} input
 * @param {string | undefined} input.modelBaseUrl 环境里的 JX_MODEL_BASE_URL
 * @param {boolean} input.platformConfigured 配置了平台地址，而且解析得出来
 * @param {boolean} [input.platformPreset] 打包的应用，包里预置了平台地址。这时不认 JX_MODEL_BASE_URL
 * @returns {ModelMode}
 */
function decideModelMode({ modelBaseUrl, platformConfigured, platformPreset = false }) {
  if (givesModelBaseUrl(modelBaseUrl) && !platformPreset) return 'base-url';
  if (platformConfigured) return 'platform';
  return 'mock';
}

/**
 * 环境里的 JX_MODEL_BASE_URL 是不是要忽略：打包的应用里预置了平台地址，又给了这个变量。
 * 忽略时这个变量不传给 DSH，壳在日志里记一行。
 * @param {object} input
 * @param {string | undefined} input.modelBaseUrl 环境里的 JX_MODEL_BASE_URL
 * @param {boolean} [input.platformPreset] 打包的应用，包里预置了平台地址
 * @returns {boolean}
 */
function ignoresModelBaseUrl({ modelBaseUrl, platformPreset = false }) {
  return platformPreset && givesModelBaseUrl(modelBaseUrl);
}

/**
 * 发行目录里的平台模型适配器。平台模式少了它，DSH 就没有模型可用，所以找不到就报错，不退回假模型。
 * @param {string} distributionDir
 * @returns {string} 绝对路径
 * @throws {Error}
 */
function locateModelAdapter(distributionDir) {
  const file = path.resolve(distributionDir, MODEL_ADAPTER_PATH);
  if (!fs.existsSync(file)) {
    throw new Error(
      `配置了平台地址，但发行目录里没有平台模型适配器：${file}。`
      + '先跑 npm run runtime:install（它会构建适配器）；只想直连别的模型地址时设 JX_MODEL_BASE_URL。',
    );
  }
  return file;
}

/**
 * 平台模式：中转起来以后，把它的地址和票据文件的路径交给 DSH。只由壳给，盖过父环境里的同名变量。
 * @param {Record<string, string>} env DSH 进程的环境变量（就地改）
 * @param {{ url: string, ticketFile: string }} broker
 */
function attachModelBroker(env, broker) {
  env[BROKER_ENV.url] = broker.url;
  env[BROKER_ENV.ticketFile] = broker.ticketFile;
}

/**
 * 登录状态变了以后，要不要把窗口里 DSH 的界面重新载入一次。
 *
 * 只有一种情况要：平台模式下，DSH 的界面已经开着（先选了「先不登录」），这时刚登录上。
 * DSH 的界面把模型目录缓存着，只在连接重置、模型或设置变更这几种事件之后才重新取，登录不在其中，
 * 不重新载入的话模型选择里一直是空的。重新载入以后界面重新问 DSH，适配器再问中转，就列出平台开放的模型了；
 * DSH 不用重启，输入框里没发出去的草稿 DSH 自己存着。
 * 在启动页上登录、启动时用存着的登录状态恢复，都发生在装载 DSH 的界面之前，不用重新载入；
 * 退出登录、登录失效也不重新载入（之后再发消息，中转答「请先登录」）。
 * @param {object} input
 * @param {ModelMode} input.mode
 * @param {string | undefined} input.previous 之前的登录状态
 * @param {string} input.status 现在的登录状态
 * @param {boolean} input.showingDsh 窗口里现在是不是 DSH 的界面
 * @returns {boolean}
 */
function reloadAfterSignIn({ mode, previous, status, showingDsh }) {
  return mode === 'platform' && status === 'signedIn' && previous !== 'signedIn' && showingDsh;
}

module.exports = {
  MODEL_ADAPTER_PATH,
  MODEL_ADAPTER_ROW,
  PLATFORM_DISABLED_ROWS,
  BROKER_ENV,
  TICKET_FILE_NAME,
  decideModelMode,
  ignoresModelBaseUrl,
  locateModelAdapter,
  attachModelBroker,
  reloadAfterSignIn,
};
