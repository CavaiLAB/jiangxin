'use strict';

/**
 * 把「从哪个发行目录启动、状态放哪里、用哪个端口、给 DSH 什么环境变量」这些决定集中在一处，
 * Electron 主进程和冒烟脚本共用。不依赖 Electron。
 */

const path = require('node:path');

const { hasPlatformPreset } = require('./account/platform-config');
const { DEFAULT_HOST, DEFAULT_PORT, DSH_PROFILE, ENV } = require('./config');
const { locateDistribution, readDistribution } = require('./distribution');
const { buildHostEnv } = require('./host');
const { BROKER_ENV, TICKET_FILE_NAME, decideModelMode, ignoresModelBaseUrl, locateModelAdapter } = require('./model-mode');
const { writeShellOverlay } = require('./overlay');
const { resolveStateRoot, prepareStateDirs } = require('./state');
const { describeVersion } = require('./version');

/**
 * @param {string | undefined} raw
 * @returns {number}
 */
function parsePort(raw) {
  if (raw === undefined || raw.trim() === '') return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`${ENV.port} 必须是 1024 到 65535 之间的整数，现在是 ${JSON.stringify(raw)}`);
  }
  return port;
}

/**
 * @param {object} input
 * @param {Record<string, string | undefined>} input.env 壳自己的环境变量
 * @param {boolean} input.isPackaged
 * @param {string} input.resourcesPath
 * @param {string} input.appDir 开发时是 apps/desktop
 * @param {string | undefined} input.bakedStateRoot
 * @param {string} input.electronBinary Electron 可执行文件（用它自带的 Node 跑 DSH）
 * @param {string} [input.productVersion] app.getVersion() 的原值；不是合规的产品版本号时按「本地开发」处理
 * @param {boolean} [input.platformConfigured] 配置了平台地址（解析得出平台）。决定没设 JX_MODEL_BASE_URL 时是不是平台模式
 * @param {unknown} [input.bakedPlatform] 打包时写进应用的平台地址（package.json 的 jiangxin.platform）。
 *   打包的应用里有这一份时，不认 JX_MODEL_BASE_URL（见 src/model-mode.js）
 * @returns {{
 *   dirs: ReturnType<typeof prepareStateDirs>,
 *   stateSource: 'env' | 'dev' | 'baked',
 *   distribution: ReturnType<typeof readDistribution>,
 *   distributionSource: 'env' | 'bundled' | 'dev',
 *   host: string,
 *   port: number,
 *   overlayFile: string,
 *   model: { mode: import('./model-mode').ModelMode, adapter: string | undefined, ticketFile: string, ignoredModelBaseUrl: boolean },
 *   hostOptions: import('./host').DshHostOptions,
 * }}
 */
function planLaunch({ env, isPackaged, resourcesPath, appDir, bakedStateRoot, electronBinary, productVersion, platformConfigured = false, bakedPlatform }) {
  const state = resolveStateRoot({ env, envName: ENV.stateDir, isPackaged, appDir, bakedStateRoot });
  const dirs = prepareStateDirs(state.root);

  const located = locateDistribution({ env, envName: ENV.distributionDir, isPackaged, resourcesPath, appDir });
  const distribution = readDistribution(located.dir);

  const host = DEFAULT_HOST;
  const port = parsePort(env[ENV.port]);

  // 模型用哪里的（见 src/model-mode.js）。平台模式要发行目录里有构建好的适配器，没有就报错。
  // 打包的应用里预置了平台地址时，不认 JX_MODEL_BASE_URL，也不把它传给 DSH。
  const platformPreset = isPackaged && hasPlatformPreset(bakedPlatform);
  const ignoredModelBaseUrl = ignoresModelBaseUrl({ modelBaseUrl: env.JX_MODEL_BASE_URL, platformPreset });
  const modelMode = decideModelMode({ modelBaseUrl: env.JX_MODEL_BASE_URL, platformConfigured, platformPreset });
  const modelAdapter = modelMode === 'platform' ? locateModelAdapter(distribution.dir) : undefined;

  // 壳的补丁排在发行目录的补丁之后。
  const overlayFile = writeShellOverlay({ generatedDir: dirs.generated, documentsDir: dirs.documents, modelAdapter });
  const patches = [...distribution.patches, overlayFile];

  const externalNode = env[ENV.hostNode];
  const useExternalNode = externalNode !== undefined && externalNode.trim() !== '';
  if (useExternalNode && !path.isAbsolute(externalNode)) {
    throw new Error(`${ENV.hostNode} 必须是绝对路径：${externalNode}`);
  }

  // 透传给 DSH 的变量：
  //   - 发行目录的补丁通过 JX_ 开头的环境变量取值（比如模型网关地址 JX_MODEL_BASE_URL），这些原样传；
  //     壳自己的开关（JX_DESKTOP_*、JX_DISTRIBUTION_DIR、JX_PACK_*）不传。
  //   - 另外用 JX_DESKTOP_PASS_ENV 点名的变量。
  //   - 模型中转的地址和票据文件（JX_MODEL_BROKER、JX_MODEL_TICKET_FILE）只由壳在平台模式下给，
  //     父环境里的同名变量一律不传，点名也不传。
  //   - 不认 JX_MODEL_BASE_URL 的时候（见上），它也不传，点名也不传。
  const shellOwn = new Set(Object.values(ENV));
  const neverPass = new Set([...Object.values(BROKER_ENV), ...(ignoredModelBaseUrl ? ['JX_MODEL_BASE_URL'] : [])]);
  const distributionNames = Object.keys(env).filter(
    (name) => name.startsWith('JX_') && !name.startsWith('JX_DESKTOP_') && !name.startsWith('JX_PACK_') && !shellOwn.has(name),
  );
  const namedPass = (env[ENV.passEnv] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name));
  const passNames = [...new Set([...distributionNames, ...namedPass])].filter((name) => !neverPass.has(name));

  // 产品版本号也交给 DSH 一份，品牌包可以显示同一个版本（一个版本号同时进壳和界面）。
  // 变量名与 Web 端的启动器（distribution/bin/jx-dsh）一致：带 v 的 JX_PRODUCT_VERSION，没注入时不设。
  const product = describeVersion(productVersion);
  // 插件管理器和 pnpm 用的 npm 源：没指定就指向本机一个不监听的端口，装插件会失败但不会外联。
  const npmRegistry = env.JX_NPM_REGISTRY !== undefined && env.JX_NPM_REGISTRY !== '' ? env.JX_NPM_REGISTRY : 'http://127.0.0.1:9/';

  const hostEnv = buildHostEnv({
    parentEnv: env,
    passNames,
    fixed: {
      // 状态目录一律显式给出，绝不让 DSH 用默认的 ~/.dsh 和 ~/.agents。
      DSH_HOME: dirs.dshHome,
      DSH_AGENTS_HOME: dirs.agentsHome,
      // 会话遥测两道都关：任何非空的 DSH_TELEMETRY_DISABLED 会把遥测那一行整行停掉
      // （packages/boot/app-boot/src/profile-context.ts）；DSH_TELEMETRY_MODE 是那一行自己读的模式。
      DSH_TELEMETRY_DISABLED: '1',
      DSH_TELEMETRY_MODE: 'DISABLED',
      // 发行目录的补丁会读这几个变量。默认工作区的位置壳还会在自己的补丁里再钉一次。
      JX_DOCUMENTS_DIR: dirs.documents,
      JX_DSH_VERSION: distribution.dshVersion,
      JX_PRODUCT_VERSION_LABEL: product.injected ? `v${product.label}` : product.label,
      ...(product.injected ? { JX_PRODUCT_VERSION: `v${product.label}` } : {}),
      JX_NPM_REGISTRY: npmRegistry,
      npm_config_registry: npmRegistry,
      npm_config_update_notifier: 'false',
      NO_UPDATE_NOTIFIER: '1',
      // 日志里不要颜色控制符。
      NO_COLOR: '1',
    },
  });

  return {
    dirs,
    stateSource: state.source,
    distribution,
    distributionSource: located.source,
    host,
    port,
    overlayFile,
    // 平台模式下，中转的地址要等它监听好才知道，由 main.js 在拉起 DSH 之前用 attachModelBroker 补进环境变量。
    model: { mode: modelMode, adapter: modelAdapter, ticketFile: path.join(dirs.run, TICKET_FILE_NAME), ignoredModelBaseUrl },
    hostOptions: {
      nodeBinary: useExternalNode ? /** @type {string} */ (externalNode) : electronBinary,
      electronAsNode: !useExternalNode,
      binJs: distribution.binJs,
      profile: DSH_PROFILE,
      patches,
      host,
      port,
      cwd: dirs.hostCwd,
      env: hostEnv,
      logFile: path.join(dirs.logs, 'dsh-host.log'),
      pidFile: path.join(dirs.run, 'dsh-host.json'),
    },
  };
}

module.exports = { planLaunch, parsePort };
