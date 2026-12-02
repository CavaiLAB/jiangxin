'use strict';

/**
 * 匠心工业智能体平台客户端的主进程（薄壳）。
 *
 * 做的事：从发行目录启动已发布的 DSH（Web 模式、只听本机），等它就绪，
 * 用它给的一次性令牌换一个认证 Cookie，然后开窗口装载它的 Web 界面。
 * 配了平台地址时，还管登录平台这一步：在主窗口里的登录层里登录（装平台的认证页，见 src/login-view.js），
 * 企业登录页在窗口里走不通时可以改在系统浏览器里登录；令牌只留在主进程，不交给 DSH，也不进页面（见 src/account/）。
 * DSH 侧栏底部的账号行（plugins/desktop-account）经预加载读展示用的账号信息、发两个动作（登录、退出登录，src/account/bridge.js）。
 * 配了平台地址、又没指定别的模型地址时（打包时预置了平台地址的，指定了也不认），DSH 用平台开放的模型（见 src/model-mode.js）：
 * DSH 调模型走壳里的本机模型中转，由中转在主进程里加上访问令牌转给平台网关；DSH 拿到的
 * 只是一张只在本机、只对这一次运行有效的票据（见 src/model-broker.js）。
 *
 * 有意不做的事：不注册 dsh:// 协议，不设开机启动，不做自动更新，
 * 不把命令行装到系统路径，不登录 DSH 上游的账号，不发产品分析。
 */

const { app, BrowserWindow, Menu, dialog, ipcMain, nativeImage, nativeTheme, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const { PRODUCT_NAME, ENV } = require('./config');
const { bridgeView, fromDshPage, isAccountAction } = require('./account/bridge');
const { keychainCipher, openInBrowser, platformFetch } = require('./account/electron');
const { accountMenuTemplate } = require('./account/menu');
const { MESSAGES, accountLine, callbackPageText, errorText, pickLang, t } = require('./account/messages');
const { platformUserAgent } = require('./account/platform-fetch');
const { resolvePlatformConfig } = require('./account/platform-config');
const { AccountSession } = require('./account/session');
const { createTokenStore } = require('./account/token-store');
const { exchangeLaunchUrl, mergeCookie } = require('./auth');
const { contextMenuTemplate } = require('./context-menu');
const { DshHost, redact } = require('./host');
const { planLaunch } = require('./launch');
const { buildMenu } = require('./menu');
const { CLOSED, TOP_BAR_HEIGHT, afterFailure, platformOrigins, shellLayerModel } = require('./login-layer');
const { LoginView } = require('./login-view');
const { decideMockModel, locateMockModel, startMockModel } = require('./mock-model');
const { startModelBroker } = require('./model-broker');
const { attachModelBroker, reloadAfterSignIn } = require('./model-mode');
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
    app.quit();
  } else {
    app.on('second-instance', () => showMainWindow());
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
/** 主窗口里的登录层（配了平台地址才有）。 */
/** @type {LoginView | undefined} */
let loginView;
/** 登录层现在的状态：启动页照着画顶部条和欢迎页。 */
/** @type {import('./login-layer').LayerState} */
let layer = CLOSED;
/** 欢迎页上要说的一句（上一次登录为什么没成）；没有是 null。 */
/** @type {string | null} */
let gateNote = null;
/** 每开始一次登录加一：晚到的结果（已经被取消、被换掉的那次）据此认出来，不再动界面。 */
let attemptSeq = 0;
/** 登录层里正在进行的那次登录（改在系统浏览器里登录时，等它收完场再开新的）。 */
/** @type {Promise<unknown> | undefined} */
let layerAttempt;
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
  const hiddenInset = option(ENV.titlebar) === 'hiddenInset';
  const facts = appFacts();
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 520,
    minHeight: 600,
    show: false,
    title: PRODUCT_NAME,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b1c' : '#ffffff',
    ...(hiddenInset && process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } } : {}),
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
    void shell.openExternal(url);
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
    pageText: callbackPageText(PRODUCT_NAME),
    log: shellLog,
  });
}

/**
 * 一次调用是不是主窗口里壳自己的启动页发来的。DSH 的界面（里面的内容可能受模型左右）发来的不认。
 * @param {Electron.IpcMainInvokeEvent} event
 * @returns {boolean}
 */
function fromShellPage(event) {
  if (mainWindow === undefined || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || event.senderFrame === null) return false;
  if (event.senderFrame !== mainWindow.webContents.mainFrame) return false;
  try {
    const url = new URL(event.senderFrame.url);
    return url.protocol === 'file:' && fileURLToPath(url) === SHELL_PAGE;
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

/** 登录回来以后把应用拉回前台。能做到多少取决于系统：macOS 上可以直接抢回来。 */
function focusApp() {
  if (!showWindows) return;
  if (process.platform === 'darwin') app.focus({ steal: true });
  showMainWindow();
}

/** 应用菜单。登录状态变了就整个重建（菜单项的文字不能原地改）。 */
function refreshMenu() {
  if (account === undefined) return;
  Menu.setApplicationMenu(buildMenu({
    productName: PRODUCT_NAME,
    showAbout: () => { showAbout(); },
    openLogs: () => { void shell.openPath(plan.dirs.logs); },
    quit: () => { void quitApp(0); },
    account: {
      label: t(lang, 'menuAccount'),
      items: /** @type {Electron.MenuItemConstructorOptions[]} */ (accountMenuTemplate({
        view: account.view,
        lang,
        signIn: () => { runUi(showLoginLayer(), '打开登录层'); },
        cancelSignIn: () => { cancelSignIn(); },
        signOut: () => { runUi(signOutAndShowLogin(), '退出登录'); },
      })),
    },
  }));
}

/** 窗口现在显示的是不是壳自己的启动页。 */
function showingShellPage() {
  if (mainWindow === undefined || mainWindow.isDestroyed()) return false;
  try {
    const url = new URL(mainWindow.webContents.getURL());
    return url.protocol === 'file:' && fileURLToPath(url) === SHELL_PAGE;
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

/** 正在切换回欢迎页准备打开登录层，避免连点两次并行跑 loadShellPage 和 startLayerSignIn。 */
let openingLogin = false;

/**
 * 登录状态变了：菜单跟着变；启动页开着就告诉它；DSH 的界面开着就告诉侧栏的账号行。
 * 启动时的登录入口由 goToDsh() 在拉回前台和提示钥匙串状态之后离开，不在这里提前放行。
 * 平台模式下 DSH 的界面开着时刚登录上，重新载入一次界面，模型选择里才列得出平台开放的模型（见 reloadAfterSignIn）。
 * @param {import('./account/session').AccountView} view
 */
function onAccountChange(view) {
  const previous = lastAccountStatus;
  lastAccountStatus = view.status;
  refreshMenu();
  if (showingShellPage()) mainWindow?.webContents.send('jx-shell:account-changed', view);
  if (showingDshPage()) mainWindow?.webContents.send('jx-desktop:account-changed', bridgeView(view));
  if (reloadAfterSignIn({ mode: plan.model.mode, previous, status: view.status, showingDsh: showingDshPage() })) {
    shellLog('平台模式：刚登录上，重新载入 DSH 的界面，列出平台开放的模型');
    mainWindow?.webContents.reload();
  }
}

/** 欢迎页和登录层上用到的文字。 */
function gateText() {
  /** @type {Record<string, string>} */
  const text = {};
  for (const key of /** @type {Array<keyof typeof MESSAGES.zh>} */ (Object.keys(MESSAGES.zh))) {
    if (key.startsWith('gate') || key.startsWith('welcome') || key.startsWith('layer')) text[key] = t(lang, key);
  }
  return text;
}

/** 启动页现在该画的登录层状态。 */
function layerPayload() {
  return { ...shellLayerModel(layer, lang), note: gateNote };
}

/**
 * 换登录层的状态，并告诉启动页。
 * @param {import('./login-layer').LayerState} next
 */
function setLayer(next) {
  layer = next;
  if (showingShellPage()) mainWindow?.webContents.send('jx-shell:layer', layerPayload());
}

/**
 * 欢迎页上说一句（上一次登录为什么没成）；null 清掉。
 * @param {string | null} note
 */
function setGateNote(note) {
  gateNote = note;
  if (showingShellPage()) mainWindow?.webContents.send('jx-shell:layer', layerPayload());
}

/** 主窗口里的登录层，第一次用时建。 */
function ensureLoginView() {
  if (loginView !== undefined || mainWindow === undefined || platformConfig === null) return loginView;
  loginView = new LoginView({
    window: mainWindow,
    origins: platformOrigins(platformConfig),
    // 和发往平台的后台请求用同一个只含 ASCII 的 User-Agent（缺省的里面有中文的应用名，网关转发时会整个拒掉）。
    userAgent: platformUserAgent({ appVersion: app.getVersion(), electronVersion: process.versions.electron }),
    popupMenus: selftestDir === undefined,
    hooks: {
      onPage: (page) => {
        if (layer.phase !== 'card' && layer.phase !== 'sso') return;
        setLayer(page.kind === 'sso' ? { phase: 'sso', host: page.host, notice: null } : { phase: 'card', host: null, notice: layer.notice });
      },
      onCallback: () => { setLayer({ phase: 'completing', host: null, notice: null }); },
      onFailed: () => { runUi(abandonLayer(t(lang, 'errorUnavailable')), '收起登录层'); },
      onEscape: () => { runUi(closeLoginLayer(), '关闭登录层'); },
      openExternal: (url) => { openExternal(url, { blockDsh: true }); },
      log: shellLog,
    },
  });
  return loginView;
}

/**
 * 回到 DSH 的界面：启动时停在登录入口的，往下走；运行中从侧栏、菜单来的，重新装载 DSH 的界面
 * （平台模式下这样模型选择里才列得出新的登录开放的模型）。
 */
async function goToDsh() {
  loginView?.close();
  setLayer(CLOSED);
  setGateNote(null);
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
}

/**
 * 主窗口回到欢迎页并打开登录层（启动时没登录、侧栏或菜单里点「登录」、退出登录以后）。
 * 已经登录了就只回到 DSH 的界面：要换工作空间是先退出，再登录时选。
 */
async function showLoginLayer() {
  if (account === undefined || platformConfig === null || mainWindow === undefined || mainWindow.isDestroyed()) return;
  if (openingLogin) return;
  if (account.view.status === 'signingIn') {
    // 已经在登录了（比如在系统浏览器里）：不另开一次，把窗口拉到前面。
    focusApp();
    return;
  }
  if (account.view.status === 'signedIn') {
    if (!showingDshPage()) await goToDsh();
    return;
  }
  openingLogin = true;
  try {
    if (!showingShellPage()) await loadShellPage('login');
    if (mainWindow === undefined || mainWindow.isDestroyed()) return;
    if (account.view.status === 'signedIn') {
      if (!showingDshPage()) await goToDsh();
      return;
    }
    if (account.view.status === 'signingIn') return;
    showMainWindow();
    startLayerSignIn({ notice: null });
  } finally {
    openingLogin = false;
  }
}

/**
 * 在登录层里开始一次登录。
 * @param {{ notice: string | null }} options notice：上一次没成的原因，显示在顶部条中间
 */
function startLayerSignIn({ notice }) {
  if (account === undefined) return;
  const view = ensureLoginView();
  if (view === undefined) return;
  const seq = ++attemptSeq;
  setGateNote(null);
  setLayer({ phase: 'card', host: null, notice });
  const attempt = account.signIn({
    display: 'popup',
    open: async (url, { redirectUri, signal }) => {
      if (signal.aborted || seq !== attemptSeq) return;
      // 这次登录被取消（关掉登录层、改在系统浏览器里登录）时把视图收掉。
      signal.addEventListener('abort', () => { if (seq === attemptSeq) loginView?.close(); }, { once: true });
      await view.open(url, redirectUri, { signal });
    },
  });
  layerAttempt = attempt.catch(() => {});
  attempt.then(
    (signedIn) => {
      if (seq !== attemptSeq) return;
      shellLog('登录层：登录成功，回到 DSH 的界面');
      // 认证页里点了「在浏览器中登录」、在系统浏览器里先完成的：把应用拉回前台。
      focusApp();
      if (!signedIn.persisted && selftestDir === undefined) {
        // 系统钥匙串用不了：这次登录只在本次运行里记着，要说一声。
        void dialog.showMessageBox({ type: 'info', message: t(lang, 'notPersistedTitle'), detail: t(lang, 'notPersistedDetail') });
      }
      runUi(goToDsh(), '回到 DSH 界面');
    },
    (error) => {
      if (seq !== attemptSeq) return;
      const next = afterFailure(error);
      if (next === 'cancelled') return;
      const message = errorText(lang, error);
      if (next === 'retry') {
        // 在认证页上走过一遍才出的错：回到卡片，原因显示在顶部条中间。
        startLayerSignIn({ notice: message });
        return;
      }
      runUi(abandonLayer(message), '收起登录层');
    },
  );
}

/**
 * 登录层这次走不下去了（连不上平台、页面载不进来、超时）：收掉登录层，原因写在欢迎页上。
 * 只在登录层正开着时生效，避免关闭视图后迟到的错误事件打断浏览器登录或重载 DSH。
 * 这一刻刚好已经登录上了（回调先到了）就回到 DSH 的界面。
 * @param {string} message
 */
async function abandonLayer(message) {
  if (layer.phase !== 'card' && layer.phase !== 'sso' && layer.phase !== 'completing') return;
  attemptSeq += 1;
  account?.cancelSignIn();
  loginView?.close();
  setLayer(CLOSED);
  if (account?.view.status === 'signedIn') {
    await goToDsh();
    return;
  }
  setGateNote(message);
}

/**
 * 关掉登录层（顶部条的关闭按钮、Esc）：取消这次登录，回到欢迎页。
 * 这一刻刚好已经登录上了（回调先到了）就回到 DSH 的界面：这次登录的收尾因为序号变了不会再管。
 */
async function closeLoginLayer() {
  if (layer.phase === 'closed' || layer.phase === 'browser') return;
  attemptSeq += 1;
  account?.cancelSignIn();
  loginView?.close();
  setLayer(CLOSED);
  if (account?.view.status === 'signedIn') await goToDsh();
}

/**
 * 企业登录页在窗口里走不通：取消窗口里的这次登录，改在系统浏览器里登录（原来的授权码加 PKCE 流程）。
 */
async function loginInBrowser() {
  if (account === undefined || (layer.phase !== 'card' && layer.phase !== 'sso')) return;
  const seq = ++attemptSeq;
  const previous = layerAttempt;
  account.cancelSignIn();
  loginView?.close();
  // 等被取消的那一次收完场（本机回调端口关掉），再开新的一次。
  await previous;
  if (seq !== attemptSeq) return;
  setLayer({ phase: 'browser', host: null, notice: null });
  shellLog('登录层：改在系统浏览器里登录');
  try {
    const view = await account.signIn();
    if (seq !== attemptSeq) return;
    focusApp();
    if (!view.persisted && selftestDir === undefined) {
      void dialog.showMessageBox({ type: 'info', message: t(lang, 'notPersistedTitle'), detail: t(lang, 'notPersistedDetail') });
    }
    await goToDsh();
  } catch (error) {
    if (seq !== attemptSeq) return;
    focusApp();
    setLayer(CLOSED);
    if (afterFailure(error) === 'cancelled') return;
    setGateNote(errorText(lang, error));
  }
}

/** 取消正在进行的登录（菜单里的「取消登录」、欢迎页上等系统浏览器时的「取消」）。 */
function cancelSignIn() {
  if (layer.phase === 'browser') {
    // 交给 loginInBrowser 里的收场：取消以后回到欢迎页。
    account?.cancelSignIn();
    return;
  }
  runUi(closeLoginLayer(), '关闭登录层');
}

/** 退出登录：清本机、让平台吊销，主窗口回到欢迎页并打开登录层。 */
async function signOutAndShowLogin() {
  if (account === undefined) return;
  const seq = ++attemptSeq;
  loginView?.close();
  setLayer(CLOSED);
  await account.signOut();
  // 吊销刷新令牌可能耗时数秒；期间如果用户又发起了新的登录或回到了 DSH，就不要再强拉回登录层。
  if (seq !== attemptSeq) return;
  await showLoginLayer();
}

/**
 * 侧栏账号行发来的两个动作。
 * @param {import('./account/bridge').AccountAction} action
 */
function runAccountAction(action) {
  shellLog(`侧栏账号行：${action}`);
  switch (action) {
    case 'signIn':
      runUi(showLoginLayer(), '打开登录层');
      break;
    case 'signOut':
      runUi(signOutAndShowLogin(), '退出登录');
      break;
  }
}

function registerAccountIpc() {
  ipcMain.handle('jx-shell:gate', (event) => (fromShellPage(event) && account !== undefined
    ? { lang, text: gateText(), view: account.view, layer: layerPayload() }
    : null));
  ipcMain.handle('jx-shell:open-login', (event) => {
    if (fromShellPage(event) && layer.phase === 'closed') runUi(showLoginLayer(), '打开登录层');
  });
  ipcMain.handle('jx-shell:close-login', (event) => {
    if (fromShellPage(event)) runUi(closeLoginLayer(), '关闭登录层');
  });
  ipcMain.handle('jx-shell:login-in-browser', (event) => {
    if (fromShellPage(event)) runUi(loginInBrowser(), '浏览器登录');
  });
  ipcMain.handle('jx-shell:cancel-sign-in', (event) => {
    if (fromShellPage(event)) cancelSignIn();
  });
  ipcMain.handle('jx-shell:enter', (event) => {
    if (!fromShellPage(event) || layer.phase !== 'closed') return;
    setGateNote(null);
    // 启动时停在登录入口：往下走；运行中从侧栏回来的：回到 DSH 的界面。
    runUi(goToDsh(), '回到 DSH 界面');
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
      ...(option(ENV.titlebar) === 'hiddenInset' ? { titlebar: 'inset' } : {}),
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
    shellLog(`DSH 意外退出：code=${String(info.code)} signal=${String(info.signal)}`);
    if (quitting) return;
    if (layer.phase !== 'closed') {
      attemptSeq += 1;
      account?.cancelSignIn();
      loginView?.close();
      setLayer(CLOSED);
    }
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
    if (dir !== undefined && selftestDir === undefined) void shell.openPath(dir);
  });

  refreshMenu();

  installRequestHooks();
  mainWindow = createMainWindow();
  mainWindow.once('ready-to-show', () => showMainWindow());
  await loadShellPage('starting');

  // DSH 这时候就开始起，和登录这一步并行：等人点「登录」的工夫它也在启动。
  const hostStarting = startHost();
  hostStarting.catch(() => {});

  // 本机存着登录状态就静默换一次令牌：成了是已登录，不在启动页停留。
  await account.restore();
  // 没登录就停在欢迎页上，并打开登录层：登录，或者关掉登录层以后选「先不登录，直接进入」。
  // 每次启动都问，不记「先不登录」这个选择。窗口不显示的运行（自检、验证）没有人点，不问。
  if (account.view.status === 'signedOut' && showWindows && selftestDir === undefined) {
    const gate = new Promise((resolve) => { leaveGate = () => resolve(undefined); });
    await loadShellPage('login');
    startLayerSignIn({ notice: null });
    // DSH 要是这时候启动失败了，也不用再等人选，直接往下走去显示失败页。
    await Promise.race([gate, hostStarting.then(() => gate, () => undefined)]);
    leaveGate = undefined;
    if (layer.phase !== 'closed') {
      // DSH 起不来：收掉登录层，这次登录一并取消。
      attemptSeq += 1;
      account.cancelSignIn();
      loginView?.close();
      setLayer(CLOSED);
    }
    if (showingShellPage()) await loadShellPage('starting');
  }

  let origin;
  try {
    origin = await hostStarting;
    dshOrigin = origin;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    shellLog(`DSH 启动失败：${message}`);
    await loadShellPage('failed', message);
    if (selftestDir !== undefined) await quitApp(1);
    return;
  }

  // 启动期间如果用户从菜单又打开了登录层，不要在登录层底下把欢迎页换成 DSH；登录完或关掉时会由 goToDsh() 载入。
  if (layer.phase === 'closed' && !openingLogin) {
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
      // 给界面操作脚本：把主窗口换成欢迎页、打开或关掉登录层、看登录层和登录状态（只有展示用的信息）。
      shell: {
        showWelcome: () => loadShellPage('login'),
        openLoginLayer: () => { startLayerSignIn({ notice: null }); },
        closeLoginLayer: () => closeLoginLayer(),
        goToDsh: () => goToDsh(),
        loginContents: () => loginView?.contents,
        loginBounds: () => ({ x: 0, y: TOP_BAR_HEIGHT }),
        layer: () => layer,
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
