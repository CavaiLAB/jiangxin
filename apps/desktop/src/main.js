'use strict';

/**
 * 匠心工业智能体平台客户端的主进程（薄壳）。
 *
 * 做的事：从发行目录启动已发布的 DSH（Web 模式、只听本机），等它就绪，
 * 用它给的一次性令牌换一个认证 Cookie，然后开窗口装载它的 Web 界面。
 * 配了平台地址时，还管登录平台这一步：在欢迎页、侧栏账号行或菜单里点「登录」后，
 * 跳转到系统浏览器完成认证（与 Claude 等桌面客户端流程一致）；登录成功后浏览器展示登录成功页，
 * 经 jiangxin://open（开发期回退本机回调）回到客户端。令牌只留在主进程，不交给 DSH，也不进页面（见 src/account/）。
 * DSH 侧栏底部的账号行（plugins/desktop-account）经预加载读展示用的账号信息、发两个动作（登录、退出登录，src/account/bridge.js）。
 * 配了平台地址、又没指定别的模型地址时（打包时预置了平台地址的，指定了也不认），DSH 用平台开放的模型（见 src/model-mode.js）：
 * DSH 调模型走壳里的本机模型中转，由中转在主进程里加上访问令牌转给平台网关；DSH 拿到的
 * 只是一张只在本机、只对这一次运行有效的票据（见 src/model-broker.js）。
 *
 * 有意不做的事：不注册 dsh:// 协议（只注册 jiangxin:// 用于登录回跳），不设开机启动，不做自动更新，
 * 不把命令行装到系统路径，不登录 DSH 上游的账号，不发产品分析。
 */

const { app, BrowserWindow, Menu, dialog, ipcMain, nativeImage, nativeTheme, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const { PRODUCT_NAME, PRODUCT_SHORT_NAME, PROTOCOL_SCHEME, PROTOCOL_OPEN_URL, LEGAL_LINKS, ENV } = require('./config');
const { bridgeView, fromDshPage, isAccountAction } = require('./account/bridge');
const { keychainCipher, openInBrowser, platformFetch } = require('./account/electron');
const { accountMenuTemplate } = require('./account/menu');
const { MESSAGES, accountLine, callbackPageText, errorText, pickLang, t } = require('./account/messages');
const { resolvePlatformConfig } = require('./account/platform-config');
const { AccountSession } = require('./account/session');
const { createTokenStore } = require('./account/token-store');
const { exchangeLaunchUrl, mergeCookie } = require('./auth');
const { contextMenuTemplate } = require('./context-menu');
const { DshHost, redact } = require('./host');
const { planLaunch } = require('./launch');
const { buildMenu } = require('./menu');
const { decideMockModel, locateMockModel, startMockModel } = require('./mock-model');
const { startModelBroker } = require('./model-broker');
const { attachModelBroker, reloadAfterSignIn } = require('./model-mode');
const { classifyProtocolArgv, createRateLimiter, isAllowedProtocolUrl, isCancelledError, resolveLegalUrl } = require('./protocol');
const { runSelftest } = require('./selftest');
const { describeVersion, displayVersion } = require('./version');

/** 开发时是 apps/desktop；打包后这个值不用。 */
const APP_DIR = path.resolve(__dirname, '..');

/**
 * 读一个开关：环境变量优先，其次是命令行上的 --jx-xxx=值。
 * 后者是给 `open App.app --args ...` 这种不方便带环境变量的启动方式用的。
 * @param {string} envName
 * @returns {string | undefined}
 */
function option(envName) {
  const fromEnv = process.env[envName];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const switchName = envName.toLowerCase().replace(/^jx_desktop_/, 'jx-').replace(/^jx_/, 'jx-').replaceAll('_', '-');
  const value = app.commandLine.getSwitchValue(switchName);
  return value === '' ? undefined : value;
}

/** 自检的输出目录；没给就不是自检。 */
const selftestDir = option(ENV.selftest);
const titlebar = option(ENV.titlebar);
const insetTitlebar = process.platform === 'darwin' && (titlebar === undefined || titlebar === 'hiddenInset');
/** 设成 0 时窗口一直不显示（自检截图不需要窗口可见）。 */
const showWindows = option(ENV.show) !== '0';
/** 设成 inactive 时窗口显示但不抢焦点。 */
const showInactive = option(ENV.show) === 'inactive';
if (!showWindows && process.platform === 'darwin') {
  // 不显示窗口的运行（验证用）也不要在程序坞里冒图标、不要抢前台。
  app.setActivationPolicy('accessory');
}

/** 壳自己的开关，合并成一份环境变量表交给 planLaunch。 */
function shellEnv() {
  const env = { ...process.env };
  for (const name of Object.values(ENV)) {
    const value = option(name);
    if (value !== undefined) env[name] = value;
  }
  return env;
}

/** 打包时用 --config.extraMetadata 写进 package.json 的信息。 */
function buildMetadata() {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
    return typeof manifest.jiangxin === 'object' && manifest.jiangxin !== null ? manifest.jiangxin : {};
  } catch {
    return {};
  }
}

// ── 启动前：定目录、做隔离。这一段必须在 ready 之前、在任何会用到用户数据目录的调用之前跑完。──

/**
 * 平台地址的配置：登录和平台模式的模型共用这一份。没配置是 null；配了但不合法也当没配置，
 * 原因记在 platformConfigError 里，等日志目录定下来再写（见 createAccount）。
 * @type {import('./account/platform-config').PlatformConfig | null}
 */
let platformConfig = null;
/** @type {unknown} */
let platformConfigError;
try {
  platformConfig = resolvePlatformConfig({
    env: shellEnv(),
    envNames: {
      issuer: ENV.platformIssuer,
      gateway: ENV.platformGateway,
      clientId: ENV.platformClientId,
      loopbackPorts: ENV.platformLoopbackPorts,
    },
    baked: buildMetadata().platform,
  });
} catch (error) {
  platformConfigError = error;
}

/** @type {ReturnType<typeof planLaunch>} */
let plan;
try {
  plan = planLaunch({
    env: shellEnv(),
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appDir: APP_DIR,
    bakedStateRoot: buildMetadata().stateRoot,
    // 用 Electron 自己的可执行文件以 Node 模式跑 DSH，应用不依赖系统里装没装 Node。
    electronBinary: process.execPath,
    productVersion: app.getVersion(),
    // 没设 JX_MODEL_BASE_URL、配置了平台地址时，用平台开放的模型。
    platformConfigured: platformConfig !== null,
    // 打包的应用里预置了平台地址时，不认 JX_MODEL_BASE_URL。
    bakedPlatform: buildMetadata().platform,
  });
} catch (error) {
  dialog.showErrorBox(`${PRODUCT_NAME} 无法启动`, error instanceof Error ? error.message : String(error));
  app.exit(1);
}

if (plan !== undefined) {
  app.setName(PRODUCT_NAME);
  // 用户数据、日志、崩溃转储都显式指到状态目录下，不用系统默认的 ~/Library/Application Support/<应用名>。
  app.setPath('userData', plan.dirs.userData);
  app.setPath('sessionData', plan.dirs.userData);
  app.setPath('crashDumps', path.join(plan.dirs.userData, 'Crashpad'));
  app.setAppLogsPath(plan.dirs.logs);

  const debugPort = option(ENV.remoteDebugPort);
  if (debugPort !== undefined) {
    if (['9222', '9229', '9230'].includes(debugPort)) {
      dialog.showErrorBox(`${PRODUCT_NAME} 无法启动`, `调试端口 ${debugPort} 留给用户自己的 DSH，请换一个（比如 9322）。`);
      app.exit(1);
    }
    app.commandLine.appendSwitch('remote-debugging-port', debugPort);
    app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1');
  }

  // 单实例锁跟着用户数据目录走，和别的应用（包括用户自己的 DSH）互不影响。
  if (!app.requestSingleInstanceLock()) {
    if (!app.isPackaged) console.info('桌面端已在运行。切换开发平台时请先完全退出桌面端，再运行 pnpm dev:desktop。');
    app.quit();
  } else {
    app.on('open-url', (event, url) => {
      event.preventDefault();
      if (!isAllowedProtocolUrl(url)) {
        shellLog('忽略不支持的协议地址');
        return;
      }
      if (mainWindowReady) focusApp();
      else pendingProtocolFocus = true;
    });
    app.on('second-instance', (_event, argv) => {
      const verdict = classifyProtocolArgv(argv);
      if (verdict === 'rejected') {
        shellLog('忽略不支持的协议地址');
        return;
      }
      if (verdict === 'allowed') {
        if (mainWindowReady) focusApp();
        else pendingProtocolFocus = true;
        return;
      }
      if (mainWindowReady) showMainWindow();
    });
    app.whenReady().then(main).catch((error) => {
      shellLog(`启动失败：${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      dialog.showErrorBox(`${PRODUCT_NAME} 无法启动`, error instanceof Error ? error.message : String(error));
      void quitApp(1);
    });
  }
}

// ── 状态 ──

/** @type {BrowserWindow | undefined} */
let mainWindow;
/** @type {BrowserWindow | undefined} */
let aboutWindow;
/** @type {DshHost | undefined} */
let host;
/** 自带的假模型（只有本机试用构建或打开开关时才有）。 */
/** @type {Awaited<ReturnType<typeof startMockModel>> | undefined} */
let mockModel;
/** 本机模型中转（只有平台模式才有）。 */
/** @type {import('./model-broker').ModelBroker | undefined} */
let modelBroker;
/** 认证 Cookie（`名字=值`）。只在主进程内存里，不进浏览器的 Cookie 存储，不写日志。 */
/** @type {string | undefined} */
let authCookie;
let quitting = false;
/**
 * 登录平台的状态机。令牌只在它里面（主进程内存）和状态目录下加密的文件里；
 * 平台模式下，本机模型中转每转一个请求向它要一次访问令牌，也在主进程里。
 * @type {AccountSession | undefined}
 */
let account;
/** 上一次通知时的登录状态（判断「刚登录上」用）。 */
/** @type {string | undefined} */
let lastAccountStatus;
/** 登录这一块的界面语言：跟系统语言走。 */
/** @type {import('./account/messages').Lang} */
let lang = 'zh';
/** 启动页停在登录入口时，调它就往下走（登录成了，或者选了先不登录）。 */
/** @type {(() => void) | undefined} */
let leaveGate;
/** 本机 DSH 的源；起来以前是 undefined。DSH 界面发来的调用只认这个源。 */
/** @type {string | undefined} */
let dshOrigin;
/** 正在系统浏览器里等登录回来。 */
let waitingForBrowser = false;
/** 欢迎页上要说的一句（上一次登录为什么没成）；没有是 null。 */
/** @type {string | null} */
let gateNote = null;
/** 每开始一次登录加一：晚到的结果（已经被取消、被换掉的那次）据此认出来，不再动界面。 */
let attemptSeq = 0;
/** 启动前若收到 jiangxin://open，就绪后拉起窗口。 */
let pendingProtocolFocus = false;
/** 主窗口已经完成首次渲染并准备好显示。 */
let mainWindowReady = false;
/** DSH 启动失败或意外停止：不再切回 starting/DSH，保留失败诊断页。 */
let hostFailed = false;
/** 启动时的静默恢复（account.restore）是否已落定。 */
let restoreDone = false;
/** 正在从欢迎页切进 DSH，防止双击或并行触发浏览器登录。 */
let enteringDsh = false;
/** 限制打开系统浏览器的外链频率（10 秒内最多 5 次）。 */
const allowExternalOpen = createRateLimiter({ limit: 5, windowMs: 10_000 });
/** 最近一次右键菜单的内容。只给自检看：自检时菜单不真的弹出来（弹出的原生菜单会卡住没人操作的窗口）。 */
/** @type {{ isEditable: boolean, hasSelection: boolean, labels: string[] } | undefined} */
let lastContextMenu;

/**
 * 写壳自己的日志。凭据先隐去。
 * @param {string} line
 */
function shellLog(line) {
  if (plan === undefined) return;
  try {
    fs.appendFileSync(path.join(plan.dirs.logs, 'desktop-shell.log'), `${new Date().toISOString()} ${redact(line)}\n`);
  } catch {
    // 日志写不了不影响运行。
  }
}

/** 关于窗口和自检要用的一份事实。 */
function appFacts() {
  const version = describeVersion(app.getVersion());
  return {
    productName: PRODUCT_NAME,
    // 界面上显示的版本取 app.getVersion()；没注入时显示「本地开发」。
    version: version.label,
    versionChannel: version.channel,
    versionInjected: version.injected,
    dshVersion: plan.distribution.dshVersion,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: `${process.platform}-${process.arch}`,
  };
}

/** DSH 的许可全文：读发行目录里那份（和实际装的版本一致），读不到就用壳里带的副本。 */
function dshLicenseText() {
  for (const file of [plan.distribution.licensePath, path.join(APP_DIR, 'assets', 'licenses', 'DSH-LICENSE.txt')]) {
    if (file === undefined) continue;
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      // 换下一个。
    }
  }
  return 'MIT License\n\nCopyright (c) 2026 DeepSeek\n\n（许可全文缺失，请联系发行方。）';
}

/** 随应用分发的许可文件目录（打包时由 scripts/after-pack.js 放进去）。开发时没有。 */
function licensesDir() {
  const dir = path.join(process.resourcesPath, 'licenses');
  return app.isPackaged && fs.existsSync(dir) ? dir : undefined;
}

// ── 窗口 ──

/** 主窗口专用的会话分区：本地存储等落在状态目录下，认证 Cookie 只对这个分区里发往本机 DSH 的请求附上。 */
function mainSession() {
  return session.fromPartition('persist:jx-main');
}

/**
 * 给主窗口的会话装两个钩子：
 *   1. 发往本机 DSH 的请求（HTTP 和 WebSocket）附上认证 Cookie；
 *   2. 记录窗口发往本机 DSH 以外的请求（可选拦截），作为外联检查的证据。
 */
function installRequestHooks() {
  const ses = mainSession();
  const hostAuthority = `${plan.host}:${String(plan.port)}`;
  const blockExternal = option(ENV.blockExternal) === '1';
  const egressLog = path.join(plan.dirs.logs, 'window-egress.log');
  const seen = new Set();

  ses.webRequest.onBeforeRequest((details, callback) => {
    let url;
    try {
      url = new URL(details.url);
    } catch {
      callback({});
      return;
    }
    const local = ['file:', 'data:', 'blob:', 'devtools:', 'about:', 'chrome:'].includes(url.protocol)
      || (['http:', 'ws:'].includes(url.protocol) && url.host === hostAuthority);
    if (local) {
      callback({});
      return;
    }
    // 只记协议、主机和路径，不记查询串（里面可能有敏感内容）。
    const record = `${url.protocol}//${url.host}${url.pathname}`;
    if (!seen.has(record)) {
      seen.add(record);
      try {
        fs.appendFileSync(egressLog, `${new Date().toISOString()} ${blockExternal ? '已拦截' : '已放行'} ${details.resourceType} ${record}\n`);
      } catch {
        // 记不了不影响运行。
      }
    }
    callback({ cancel: blockExternal });
  });

  // 过滤式不带端口（老版本的匹配式不认端口），进回调后再精确比对主机和端口。
  ses.webRequest.onBeforeSendHeaders({ urls: [`http://${plan.host}/*`, `ws://${plan.host}/*`] }, (details, callback) => {
    if (authCookie === undefined || new URL(details.url).host !== hostAuthority) {
      callback({});
      return;
    }
    const headers = { ...details.requestHeaders };
    const key = Object.keys(headers).find((name) => name.toLowerCase() === 'cookie');
    headers[key ?? 'Cookie'] = mergeCookie(key === undefined ? undefined : headers[key], authCookie);
    callback({ requestHeaders: headers });
  });

  // 权限一律按最小给：只放行本机界面的剪贴板，其余拒绝并记一笔。
  ses.setPermissionRequestHandler((_contents, permission, callback, details) => {
    let fromHost = false;
    try {
      fromHost = new URL(details.requestingUrl).host === hostAuthority;
    } catch {
      fromHost = false;
    }
    const allowed = fromHost && ['clipboard-read', 'clipboard-sanitized-write'].includes(permission);
    if (!allowed) shellLog(`拒绝了权限请求：${permission}`);
    callback(allowed);
  });
}

function createMainWindow() {
  const facts = appFacts();
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 520,
    minHeight: 640,
    show: false,
    title: PRODUCT_NAME,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b1c' : '#ffffff',
    ...(insetTitlebar ? {
      titleBarStyle: 'hiddenInset',
      titleBarOverlay: true,
      trafficLightPosition: { x: 16, y: 16 },
    } : {}),
    webPreferences: {
      session: mainSession(),
      preload: path.join(__dirname, 'preload.js'),
      // 给预加载脚本的只读信息：版本取 app.getVersion()，经参数交给预加载脚本。
      additionalArguments: [
        `--jx-app-version=${app.getVersion()}`,
        `--jx-display-version=${facts.version}`,
        `--jx-dsh-version=${facts.dshVersion}`,
        // 配了平台地址才给 DSH 的界面账号行用的那条路（preload.js 的 jiangxinDesktop.account）。
        ...(platformConfig === null ? [] : ['--jx-account=1']),
      ],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  });

  // 页面自己的标题由品牌包换（packages/brand-theme）。壳这一层的窗口标题固定用产品全称。
  window.on('page-title-updated', (event) => event.preventDefault());

  if (insetTitlebar) {
    const workspaceChrome = fs.readFileSync(path.join(__dirname, 'workspace-titlebar.css'), 'utf8');
    window.webContents.on('dom-ready', () => {
      if (showingDshPage()) runUi(window.webContents.insertCSS(workspaceChrome), '设置工作台窗口拖动区');
    });
  }

  // 关窗只隐藏：DSH 和页面继续跑，任务不中断；点程序坞图标再显示。退出走菜单或 ⌘Q。
  window.on('close', (event) => {
    if (quitting || process.platform !== 'darwin') return;
    event.preventDefault();
    window.hide();
  });
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = undefined;
  });

  // 新窗口一律不开；外部链接交给系统浏览器。
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  // 页面内的跳转只允许留在本机 DSH 上（核协议和源，不放行 blob: 等包装协议）。
  window.webContents.on('will-navigate', (event, url) => {
    try {
      const parsed = new URL(url);
      if (host !== undefined && (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === host.origin) return;
    } catch {
      // 解析不了：下面拦下。
    }
    event.preventDefault();
    openExternal(url);
  });
  // 右键菜单：Electron 默认不弹，输入框里的剪切、拷贝、粘贴要壳来补。
  window.webContents.on('context-menu', (_event, params) => {
    const template = contextMenuTemplate(params);
    lastContextMenu = {
      isEditable: params.isEditable,
      hasSelection: params.selectionText.length > 0,
      labels: template.flatMap((item) => (item.label === undefined ? [] : [item.label])),
    };
    if (template.length === 0 || selftestDir !== undefined) return;
    Menu.buildFromTemplate(/** @type {Electron.MenuItemConstructorOptions[]} */ (template)).popup({ window });
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    shellLog(`渲染进程退出：${details.reason}`);
  });
  return window;
}

/**
 * 外部链接用系统浏览器打开。只放行 http 和 https；自检时不打开。
 * @param {string} url
 * @param {{ blockDsh?: boolean }} [options]
 */
function openExternal(url, options = {}) {
  try {
    const parsed = new URL(url);
    if (selftestDir !== undefined) return;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    if (options.blockDsh && dshOrigin !== undefined && parsed.origin === dshOrigin) return;
    if (!allowExternalOpen()) return;
    void shell.openExternal(url).catch((error) => {
      shellLog(`打开外部链接失败：${error instanceof Error ? error.message : String(error)}`);
    });
  } catch {
    // 不是合法地址，忽略。
  }
}

/**
 * 按显示方式把一个窗口亮出来。
 * @param {BrowserWindow} window
 */
function reveal(window) {
  if (!showWindows || window.isDestroyed()) return;
  if (showInactive) {
    window.showInactive();
    return;
  }
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function showMainWindow() {
  if (mainWindow !== undefined) reveal(mainWindow);
}

function showAbout() {
  if (aboutWindow !== undefined && !aboutWindow.isDestroyed()) {
    reveal(aboutWindow);
    return aboutWindow;
  }
  const window = new BrowserWindow({
    width: 520,
    height: 660,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: `关于${PRODUCT_NAME}`,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b1c' : '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'about-preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  aboutWindow = window;
  window.setMenuBarVisibility(false);
  window.on('closed', () => {
    if (aboutWindow === window) aboutWindow = undefined;
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.once('ready-to-show', () => reveal(window));
  void window.loadFile(path.join(__dirname, 'about.html'));
  return window;
}

// ── 登录平台 ──

/** 启动页的文件路径。登录入口的调用只认从这一页发来的。 */
const SHELL_PAGE = path.join(__dirname, 'loading.html');

/** 自检时交给令牌存取的「钥匙串」：一直用不了，所以不加密、不落盘，也不去动系统钥匙串。 */
const NO_KEYCHAIN = Object.freeze({
  available: () => false,
  encrypt: () => { throw new Error('自检时不用系统钥匙串'); },
  decrypt: () => { throw new Error('自检时不用系统钥匙串'); },
});

/**
 * 按配置建登录状态机。没配平台地址，或者配得不合法，登录就不可用，其余照常。
 * @returns {AccountSession}
 */
function createAccount() {
  const config = platformConfig;
  if (platformConfigError !== undefined) {
    shellLog(`平台地址的配置不合法，登录不可用：${platformConfigError instanceof Error ? platformConfigError.message : String(platformConfigError)}`);
  } else {
    shellLog(config === null
      ? '没有配置平台地址，不显示登录入口'
      : `平台地址（${config.source === 'env' ? '环境变量' : '安装包预置'}）：身份服务 ${config.issuer}，网关 ${config.gateway}，客户端 ${config.clientId}`);
  }
  return new AccountSession({
    config,
    // 自检不碰系统钥匙串：登录照常走，只是不存到本机（和钥匙串用不了时一样）。
    store: createTokenStore({ file: path.join(plan.dirs.account, 'session.json'), cipher: selftestDir === undefined ? keychainCipher() : NO_KEYCHAIN, log: shellLog }),
    fetch: platformFetch,
    openBrowser: openInBrowser,
    pageText: callbackPageText(PRODUCT_NAME, PRODUCT_SHORT_NAME),
    // 打包版通过 jiangxin://open 协议唤起客户端；开发期未注册协议时回退本机回调接口拉起窗口。
    openAppUrl: app.isPackaged ? PROTOCOL_OPEN_URL : undefined,
    onOpenApp: app.isPackaged ? undefined : () => { focusApp(); },
    log: shellLog,
  });
}

/**
 * 一次调用是不是主窗口里壳自己的欢迎页（state=login）发来的。DSH 界面或启动/失败页发来的不认。
 * @param {Electron.IpcMainInvokeEvent} event
 * @returns {boolean}
 */
function fromShellPage(event) {
  if (mainWindow === undefined || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || event.senderFrame === null) return false;
  if (event.senderFrame !== mainWindow.webContents.mainFrame) return false;
  try {
    const url = new URL(event.senderFrame.url);
    return url.protocol === 'file:' && fileURLToPath(url) === SHELL_PAGE && url.searchParams.get('state') === 'login';
  } catch {
    return false;
  }
}

/**
 * 一次调用是不是主窗口里本机 DSH 的界面发来的（侧栏的账号行）。
 * @param {Electron.IpcMainInvokeEvent} event
 * @returns {boolean}
 */
function fromDsh(event) {
  if (mainWindow === undefined || mainWindow.isDestroyed()) return false;
  return fromDshPage({
    fromMainWindow: event.sender === mainWindow.webContents,
    fromMainFrame: event.senderFrame !== null && event.senderFrame === mainWindow.webContents.mainFrame,
    frameUrl: event.senderFrame?.url,
    dshOrigin,
  });
}

/** 登录回来以后把应用拉回前台。能做到多少取决于系统：macOS 上非 inactive 模式可以直接抢回来。 */
function focusApp() {
  if (!showWindows) return;
  if (process.platform === 'darwin' && !showInactive) app.focus({ steal: true });
  showMainWindow();
}

/** 应用菜单。登录状态变了就整个重建（菜单项的文字不能原地改）。 */
function refreshMenu() {
  if (account === undefined) return;
  Menu.setApplicationMenu(buildMenu({
    productName: PRODUCT_NAME,
    showAbout: () => { showAbout(); },
    openLogs: () => { void shell.openPath(plan.dirs.logs).catch(() => {}); },
    quit: () => { void quitApp(0); },
    account: {
      label: t(lang, 'menuAccount'),
      items: /** @type {Electron.MenuItemConstructorOptions[]} */ (accountMenuTemplate({
        view: account.view,
        lang,
        signIn: () => { runUi(showWelcome({ startSignIn: true }), '浏览器登录'); },
        cancelSignIn: () => { cancelSignIn(); },
        signOut: () => { runUi(signOutAndShowWelcome(), '退出登录'); },
      })),
    },
  }));
}

/**
 * 窗口现在显示的是不是壳自己的启动页；传 expectedState 时同时核对 state 参数（如 'login'）。
 * @param {'starting' | 'failed' | 'login'} [expectedState]
 * @returns {boolean}
 */
function showingShellPage(expectedState) {
  if (mainWindow === undefined || mainWindow.isDestroyed()) return false;
  try {
    const url = new URL(mainWindow.webContents.getURL());
    if (url.protocol !== 'file:' || fileURLToPath(url) !== SHELL_PAGE) return false;
    return expectedState === undefined || url.searchParams.get('state') === expectedState;
  } catch {
    return false;
  }
}

/** 窗口里现在是不是 DSH 的界面。 */
function showingDshPage() {
  if (mainWindow === undefined || mainWindow.isDestroyed() || host === undefined) return false;
  try {
    const parsed = new URL(mainWindow.webContents.getURL());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === host.origin;
  } catch {
    return false;
  }
}

/**
 * 兜住界面动作里没被接住的异步错误，记进日志，不让 Electron 报未处理的拒绝。
 * @param {Promise<unknown>} promise
 * @param {string} label
 */
function runUi(promise, label) {
  promise.catch((error) => {
    shellLog(`${label}失败：${error instanceof Error ? error.message : String(error)}`);
  });
}

/** 正在切换回欢迎页准备发起登录，避免连点两次并行跑 loadShellPage 和 startBrowserSignIn。 */
let openingLogin = false;

/**
 * 登录状态变了：菜单跟着变；启动页开着就告诉它；DSH 的界面开着就告诉侧栏的账号行。
 * 启动时的登录入口由 goToDsh() 在登录完成后离开。
 * 平台模式下 DSH 的界面开着时刚登录上，重新载入一次界面，模型选择里才列得出平台开放的模型（见 reloadAfterSignIn）。
 * @param {import('./account/session').AccountView} view
 */
function onAccountChange(view) {
  const previous = lastAccountStatus;
  lastAccountStatus = view.status;
  refreshMenu();
  if (showingShellPage('login')) mainWindow?.webContents.send('jx-shell:account-changed', view);
  if (showingDshPage()) mainWindow?.webContents.send('jx-desktop:account-changed', bridgeView(view));
  if (reloadAfterSignIn({ mode: plan.model.mode, previous, status: view.status, showingDsh: showingDshPage() })) {
    shellLog('平台模式：刚登录上，重新载入 DSH 的界面，列出平台开放的模型');
    mainWindow?.webContents.reload();
  }
}

/** 欢迎页上用到的文字。 */
function gateText() {
  /** @type {Record<string, string>} */
  const text = {};
  for (const key of /** @type {Array<keyof typeof MESSAGES.zh>} */ (Object.keys(MESSAGES.zh))) {
    if (key.startsWith('gate') || key.startsWith('welcome')) text[key] = t(lang, key);
  }
  return text;
}

/** 启动页现在该画的等待与错误状态。 */
function gatePayload() {
  return { waiting: waitingForBrowser, note: gateNote };
}

/**
 * 更新欢迎页状态并通知页面。
 * @param {{ waiting?: boolean, note?: string | null }} patch
 */
function setGateState(patch) {
  if (patch.waiting !== undefined) waitingForBrowser = patch.waiting;
  if (patch.note !== undefined) gateNote = patch.note;
  if (showingShellPage('login')) mainWindow?.webContents.send('jx-shell:gate-state', gatePayload());
}

/**
 * 回到 DSH 的界面：启动时停在登录入口的，往下走；运行中从侧栏、菜单来的，重新装载 DSH 的界面
 * （平台模式下这样模型选择里才列得出新的登录开放的模型）。
 */
async function goToDsh() {
  if (hostFailed || enteringDsh) return;
  enteringDsh = true;
  try {
    setGateState({ waiting: false, note: null });
    if (leaveGate !== undefined) {
      leaveGate();
      return;
    }
    if (mainWindow === undefined || mainWindow.isDestroyed()) return;
    if (dshOrigin === undefined) {
      await loadShellPage('starting');
      return;
    }
    await mainWindow.loadURL(`${dshOrigin}/`);
    mainWindow.setTitle(PRODUCT_NAME);
  } finally {
    enteringDsh = false;
  }
}

/**
 * 主窗口回到欢迎页；startSignIn 为 true 时同时跳到系统浏览器发起登录。
 * 已经登录了就只回到 DSH 的界面：要换工作空间是先退出，再登录时选。
 * @param {{ startSignIn?: boolean }} [options]
 */
async function showWelcome({ startSignIn = false } = {}) {
  if (account === undefined || platformConfig === null || mainWindow === undefined || mainWindow.isDestroyed()) return;
  if (hostFailed || !restoreDone || enteringDsh || openingLogin) return;
  if (account.view.status === 'signingIn') {
    focusApp();
    return;
  }
  if (account.view.status === 'signedIn') {
    if (!showingDshPage()) await goToDsh();
    return;
  }
  openingLogin = true;
  try {
    if (!showingShellPage('login')) await loadShellPage('login');
    if (hostFailed || mainWindow === undefined || mainWindow.isDestroyed()) return;
    if (account.view.status === 'signedIn') {
      if (!showingDshPage()) await goToDsh();
      return;
    }
    if (account.view.status === 'signingIn') return;
    showMainWindow();
    if (startSignIn) void startBrowserSignIn();
  } finally {
    openingLogin = false;
  }
}

/**
 * 在系统浏览器里完成登录（授权码 + PKCE + 本机回环回调）。
 * 登录成功后浏览器显示确认页，主窗口在后台进入 DSH；用户点击「打开 匠心」时再回到前台。
 */
async function startBrowserSignIn() {
  if (account === undefined || waitingForBrowser || hostFailed) return;
  const seq = ++attemptSeq;
  setGateState({ waiting: true, note: null });
  shellLog('登录：打开系统浏览器进行验证');
  /** @type {import('./account/session').AccountView} */
  let view;
  try {
    view = await account.signIn();
  } catch (error) {
    if (seq !== attemptSeq) return;
    focusApp();
    setGateState({ waiting: false, note: isCancelledError(error) ? null : errorText(lang, error) });
    return;
  }
  if (seq !== attemptSeq) return;
  const window = mainWindow;
  if (!view.persisted && selftestDir === undefined && window !== undefined && !window.isDestroyed()) {
    // 钥匙串不可用时，等用户回到客户端再提醒，不让系统弹窗盖住浏览器里的登录成功页。
    const showNotice = () => {
      if (seq !== attemptSeq || account?.view.status !== 'signedIn') return;
      void dialog.showMessageBox(window, { type: 'info', message: t(lang, 'notPersistedTitle'), detail: t(lang, 'notPersistedDetail') });
    };
    if (window.isFocused()) showNotice();
    else window.once('focus', showNotice);
  }
  try {
    await goToDsh();
  } catch (error) {
    shellLog(`登录后进入 DSH 界面失败：${error instanceof Error ? error.message : String(error)}`);
  }
}

/** 取消正在进行的浏览器登录（菜单里的「取消登录」、欢迎页上的「取消」）。 */
function cancelSignIn() {
  if (!waitingForBrowser) return;
  account?.cancelSignIn();
}

/** 退出登录：清本机后立即回到欢迎页（不自动弹出浏览器），平台侧吊销在后台完成。 */
async function signOutAndShowWelcome() {
  if (account === undefined) return;
  const seq = ++attemptSeq;
  setGateState({ waiting: false, note: null });
  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(undefined);
    };
    runUi(account.signOut({ onLocalSignedOut: done }).finally(done), '退出登录');
  });
  // 如果在清本机期间用户又发起了新的登录或回到了 DSH，就不要再强拉回欢迎页。
  if (seq !== attemptSeq) return;
  await showWelcome({ startSignIn: false });
}

/**
 * 侧栏账号行发来的两个动作。
 * @param {import('./account/bridge').AccountAction} action
 */
function runAccountAction(action) {
  shellLog(`侧栏账号行：${action}`);
  switch (action) {
    case 'signIn':
      runUi(showWelcome({ startSignIn: true }), '浏览器登录');
      break;
    case 'signOut':
      runUi(signOutAndShowWelcome(), '退出登录');
      break;
  }
}

function registerAccountIpc() {
  ipcMain.handle('jx-shell:gate', (event) => (fromShellPage(event) && account !== undefined
    ? { lang, text: gateText(), view: account.view, gate: gatePayload(), legal: LEGAL_LINKS }
    : null));
  ipcMain.handle('jx-shell:sign-in', (event) => {
    if (fromShellPage(event) && !waitingForBrowser && !enteringDsh) runUi(showWelcome({ startSignIn: true }), '浏览器登录');
  });
  ipcMain.handle('jx-shell:cancel-sign-in', (event) => {
    if (fromShellPage(event)) cancelSignIn();
  });
  ipcMain.handle('jx-shell:enter', (event) => {
    if (!fromShellPage(event) || waitingForBrowser || enteringDsh) return;
    setGateState({ waiting: false, note: null });
    // 启动时停在登录入口：往下走；运行中从侧栏回来的：回到 DSH 的界面。
    runUi(goToDsh(), '回到 DSH 界面');
  });
  ipcMain.handle('jx-shell:open-legal', (event, kind) => {
    if (!fromShellPage(event)) return;
    const url = resolveLegalUrl(kind);
    if (url !== null) openExternal(url, { blockDsh: true });
  });

  // DSH 界面里的账号行：读展示用的信息、发两个动作。只认主窗口主框架里本机 DSH 的界面。
  ipcMain.handle('jx-desktop:account-get', (event) => (fromDsh(event) && account !== undefined
    ? bridgeView(account.view)
    : null));
  ipcMain.handle('jx-desktop:account-action', (event, action) => {
    if (!fromDsh(event) || !isAccountAction(action) || account === undefined || platformConfig === null) return { ok: false };
    runAccountAction(action);
    return { ok: true };
  });
}

// ── 启动与退出 ──

/**
 * 启动页：DSH 还没起来时窗口里显示这个；没登录时也在这一页上给登录入口。
 * @param {'starting' | 'failed' | 'login'} state
 * @param {string} [message]
 */
async function loadShellPage(state, message) {
  if (mainWindow === undefined || mainWindow.isDestroyed()) return;
  await mainWindow.loadFile(path.join(__dirname, 'loading.html'), {
    query: {
      state,
      name: PRODUCT_NAME,
      // 隐藏标题栏时红绿灯嵌在页面左上角，顶部条要给它让出位置。
      ...(insetTitlebar ? { titlebar: 'inset' } : {}),
      ...(message === undefined ? {} : { message: redact(message).slice(0, 2000) }),
    },
  });
}

/**
 * 本机试用构建：DSH 启动前起自带的假模型，把它的地址和假密钥交给 DSH。
 * 起不来只记一笔、照样启动 DSH（界面能开，只是发消息会失败）。
 */
async function startBundledMockModel() {
  let decision;
  try {
    decision = decideMockModel({
      option: option(ENV.mockModel),
      baked: buildMetadata().mockModel,
      modelBaseUrl: plan.hostOptions.env.JX_MODEL_BASE_URL,
    });
  } catch (error) {
    shellLog(`不起自带的假模型：${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  if (!decision.enabled) {
    if (decision.reason !== '没有打开') shellLog(`不起自带的假模型：${decision.reason}`);
    return;
  }
  try {
    mockModel = await startMockModel({
      nodeBinary: plan.hostOptions.nodeBinary,
      electronAsNode: plan.hostOptions.electronAsNode,
      script: locateMockModel({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, appDir: APP_DIR }),
      logsDir: plan.dirs.logs,
    });
    plan.hostOptions.env.JX_MODEL_BASE_URL = mockModel.baseURL;
    plan.hostOptions.env.JX_MODEL_API_KEY = mockModel.apiKey;
    shellLog(`自带的假模型已就绪：${mockModel.baseURL}（进程 ${String(mockModel.pid)}，${decision.reason}）`);
  } catch (error) {
    shellLog(`自带的假模型没起来，照样启动 DSH：${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 平台模式：DSH 启动前起本机模型中转，把它的地址和票据文件交给 DSH（见 src/model-mode.js）。
 * 中转起不来，DSH 就没有模型可用，所以不往下启动，显示失败页。
 */
async function startPlatformModels() {
  try {
    const mock = decideMockModel({ option: option(ENV.mockModel), baked: buildMetadata().mockModel, modelBaseUrl: undefined });
    if (mock.enabled) shellLog(`平台模式：不起自带的假模型（${mock.reason}）`);
  } catch {
    // 开关的值不合法：平台模式下反正不起。
  }
  modelBroker = await startModelBroker({
    gateway: /** @type {import('./account/platform-config').PlatformConfig} */ (platformConfig).gateway,
    // 令牌只在主进程里交给中转；没登录时是 null，中转据此答「没有模型」「请先登录」。
    accessToken: (options) => (account === undefined ? Promise.resolve(null) : account.accessTokenForBroker(options)),
    fetch: platformFetch,
    ticketFile: plan.model.ticketFile,
    log: shellLog,
  });
  attachModelBroker(plan.hostOptions.env, modelBroker);
  shellLog(`模型：平台开放的模型，本机模型中转在 ${modelBroker.url}`);
}

async function startHost() {
  if (plan.model.ignoredModelBaseUrl) {
    shellLog('安装包里预置了平台地址：忽略了环境变量 JX_MODEL_BASE_URL，不直连它给的地址，也不把它传给 DSH');
  }
  if (plan.model.mode === 'platform') {
    await startPlatformModels();
  } else {
    if (plan.model.mode === 'base-url') shellLog('模型：直连 JX_MODEL_BASE_URL 给的地址');
    await startBundledMockModel();
  }
  host = new DshHost(plan.hostOptions);
  host.on('exit', (/** @type {{ code: number | null, signal: string | null, tail: string }} */ info) => {
    authCookie = undefined;
    dshOrigin = undefined;
    hostFailed = true;
    shellLog(`DSH 意外退出：code=${String(info.code)} signal=${String(info.signal)}`);
    if (quitting) return;
    if (waitingForBrowser) {
      attemptSeq += 1;
      account?.cancelSignIn();
      setGateState({ waiting: false, note: null });
    }
    leaveGate?.();
    runUi(loadShellPage('failed', `DSH 意外停止了（code=${String(info.code)}）。日志在 ${plan.hostOptions.logFile}`), '显示失败页');
    if (selftestDir !== undefined) void quitApp(1);
  });
  const { origin, launchUrl } = await host.start();
  // 主进程自己用令牌换 Cookie；令牌不进页面，也不出现在窗口的地址里。
  authCookie = await exchangeLaunchUrl(launchUrl);
  shellLog(`DSH 已就绪：${origin}（进程 ${String(host.pid)}）`);
  return origin;
}

async function main() {
  shellLog(
    `启动 ${PRODUCT_NAME}：版本 ${displayVersion(app.getVersion())}，打包=${String(app.isPackaged)}，`
    + `发行目录 ${plan.distribution.dir}（${plan.distributionSource}），DSH ${plan.distribution.dshVersion}，`
    + `状态目录 ${plan.dirs.root}（${plan.stateSource}）`,
  );

  // 系统自带的关于面板也填上（菜单走的是自己的关于窗口，这里是兜底）。
  app.setAboutPanelOptions({
    applicationName: PRODUCT_NAME,
    applicationVersion: displayVersion(app.getVersion()),
    version: '',
    credits: `基于 DSH ${plan.distribution.dshVersion} 构建`,
    copyright: 'DSH 部分：Copyright (c) 2026 DeepSeek，按 MIT 许可使用',
  });
  if (!app.isPackaged && process.platform === 'darwin') {
    // 没打包时系统显示的是 Electron 的图标和名字；程序坞图标可以临时换成我们的。
    app.dock?.setIcon(nativeImage.createFromPath(path.join(APP_DIR, 'assets', 'icon-512.png')));
  }
  if (app.isPackaged && selftestDir === undefined) {
    // 打包版注册 jiangxin:// 协议（只用于浏览器登录成功页点「打开 匠心」唤起窗口；绝不注册 dsh://；自检时不改写系统默认处理器）。
    app.setAsDefaultProtocolClient(PROTOCOL_SCHEME);
  }

  lang = pickLang(app.getLocale());
  account = createAccount();
  lastAccountStatus = account.view.status;
  account.on('change', onAccountChange);
  registerAccountIpc();

  ipcMain.handle('jx-about:info', () => ({
    ...appFacts(),
    dshLicense: dshLicenseText(),
    hasLicensesDir: licensesDir() !== undefined,
    // 一行字：登录的是谁、在哪个工作空间。
    account: account === undefined ? '' : accountLine(lang, account.view),
  }));
  ipcMain.handle('jx-about:open-licenses', () => {
    const dir = licensesDir();
    if (dir !== undefined && selftestDir === undefined) void shell.openPath(dir).catch(() => {});
  });

  refreshMenu();

  installRequestHooks();
  mainWindow = createMainWindow();
  mainWindow.once('ready-to-show', () => {
    mainWindowReady = true;
    if (pendingProtocolFocus) {
      pendingProtocolFocus = false;
      focusApp();
    } else {
      showMainWindow();
    }
  });
  await loadShellPage('starting');

  // DSH 这时候就开始起，和登录这一步并行：等人点「登录」的工夫它也在启动。
  const hostStarting = startHost();
  hostStarting.catch(() => {});

  // 本机存着登录状态就静默换一次令牌：成了是已登录，不在启动页停留。
  await account.restore();
  restoreDone = true;
  // 没登录就停在欢迎页上：点「登录」跳转到系统浏览器验证，或选「先不登录，直接进入」。
  // 每次启动都问，不记「先不登录」这个选择。窗口不显示的运行（自检、验证）没有人点，不问。
  if (!hostFailed && account.view.status === 'signedOut' && showWindows && selftestDir === undefined) {
    const gate = new Promise((resolve) => { leaveGate = () => resolve(undefined); });
    await loadShellPage('login');
    // DSH 要是这时候启动失败了，也不用再等人选，直接往下走去显示失败页。
    await Promise.race([gate, hostStarting.then(() => gate, () => undefined)]);
    leaveGate = undefined;
    if (waitingForBrowser) {
      // DSH 起不来：取消正在等待的浏览器登录。
      attemptSeq += 1;
      account.cancelSignIn();
      setGateState({ waiting: false, note: null });
    }
    if (!hostFailed && showingShellPage('login')) await loadShellPage('starting');
  }

  let origin;
  try {
    origin = await hostStarting;
    if (hostFailed) return;
    dshOrigin = origin;
  } catch (error) {
    hostFailed = true;
    dshOrigin = undefined;
    const message = error instanceof Error ? error.message : String(error);
    shellLog(`DSH 启动失败：${message}`);
    await loadShellPage('failed', message);
    if (selftestDir !== undefined) await quitApp(1);
    return;
  }

  // 启动期间如果用户从菜单又发起了登录，不要在等待页底下把欢迎页换成 DSH；登录完或取消时会由 goToDsh() 载入。
  if (!hostFailed && !waitingForBrowser && !openingLogin) {
    // 装载的是不带令牌的干净地址。
    await mainWindow.loadURL(`${origin}/`);
    mainWindow.setTitle(PRODUCT_NAME);
  }

  if (selftestDir !== undefined) {
    // 界面操作脚本会在主进程里执行，所以只在开发启动和本机构建里认。
    const stepsFile = !app.isPackaged || buildMetadata().channel === 'dev' ? option(ENV.selftestSteps) : undefined;
    const ok = await runSelftest({
      outDir: selftestDir,
      mainWindow,
      openAbout: showAbout,
      stepsFile,
      takeContextMenu: () => {
        const menu = lastContextMenu;
        lastContextMenu = undefined;
        return menu;
      },
      // 给界面操作脚本：把主窗口换成欢迎页、看登录状态与欢迎页状态（只有展示用的信息）。
      shell: {
        showWelcome: () => loadShellPage('login'),
        goToDsh: () => goToDsh(),
        gate: () => gatePayload(),
        account: () => account?.view,
        // 中途没过时收尾用：退出登录（让平台吊销），免得在联调环境里留下这次的登录。
        signOut: () => account?.signOut(),
        dshOrigin: () => dshOrigin,
      },
      facts: {
        ...appFacts(),
        appName: app.getName(),
        appVersion: app.getVersion(),
        isPackaged: app.isPackaged,
        exePath: app.getPath('exe'),
        userData: app.getPath('userData'),
        logs: app.getPath('logs'),
        distributionDir: plan.distribution.dir,
        distributionSource: plan.distributionSource,
        stateRoot: plan.dirs.root,
        stateSource: plan.stateSource,
        dshHome: plan.dirs.dshHome,
        origin,
        hostPid: host?.pid,
        hostRunner: plan.hostOptions.electronAsNode ? 'electron-as-node' : 'external-node',
        patches: plan.hostOptions.patches,
        // 模型用哪里的：base-url、platform、mock（src/model-mode.js）。
        modelMode: plan.model.mode,
        // 登录状态（只有展示用的信息，没有令牌）。
        account: account.view,
      },
      log: shellLog,
    }).catch((error) => {
      shellLog(`自检出错：${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      return false;
    });
    await quitApp(ok ? 0 : 1);
  }
}

app.on('activate', () => showMainWindow());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') void quitApp(0);
});
// ⌘Q、程序坞菜单的退出都会到这里：先把 DSH 停干净再真正退出。
app.on('before-quit', (event) => {
  if (quitting) return;
  event.preventDefault();
  void quitApp(0);
});

/**
 * 退出：停掉 DSH，再退出应用。
 * @param {number} code
 */
async function quitApp(code) {
  if (quitting) return;
  quitting = true;
  authCookie = undefined;
  // 停掉续期，收掉正在进行的登录（连同本机的回调端口）。本机存着的登录状态不动。
  account?.dispose();
  try {
    await host?.stop();
  } catch (error) {
    shellLog(`停 DSH 时出错：${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await mockModel?.stop();
  } catch (error) {
    shellLog(`停假模型时出错：${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    // DSH 停了以后再停中转：断开还在转的请求，删掉票据文件。
    await modelBroker?.close();
  } catch (error) {
    shellLog(`停模型中转时出错：${error instanceof Error ? error.message : String(error)}`);
  }
  shellLog(`退出，code=${String(code)}`);
  app.exit(code);
}
