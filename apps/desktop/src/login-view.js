'use strict';

/**
 * 登录层的视图：主窗口上叠的一个透明底的 WebContentsView，装平台的授权页。只是 Electron 这一层的接线，
 * 放行哪些跳转、视图放在哪都在 login-layer.js（不依赖 Electron，有单测）。
 *
 *   - 独立的会话分区 persist:jx-login：和主窗口、和发往平台的后台请求都不相干。每次打开前清掉 Cookie
 *     （每次都是干净的登录，不沿用上一次、更不沿用浏览器里的登录），本地存储留着（认证页靠它记「上次登录」）。
 *   - 不加预加载，开沙箱和 contextIsolation，不开 webviewTag；新窗口一律不开，http、https 链接交给系统浏览器；
 *     权限请求一律拒绝；不下载。
 *   - User-Agent 只含 ASCII（缺省的里面有中文的应用名，平台网关转发时会整个拒掉），和发往平台的后台请求用同一个。
 *   - 主框架跳到这次登录的本机回调时先把视图藏起来，由主进程在启动页上显示「正在登录…」；回调照常落到本机端口。
 *   - 每次打开都等这一页载完（did-finish-load）再显示：认证页的脚本给 html 加上 jx-compact（紧凑卡片、透明底）以前，
 *     整页是网页登录页的底色，直接显示会闪一下。载得慢时过 REVEAL_FALLBACK_MS 照样显示，免得登录层一直是空的。
 */

const { Menu, WebContentsView, session } = require('electron');

const { contextMenuTemplate } = require('./context-menu');
const { viewBounds, classifyNavigation, opensInBrowser } = require('./login-layer');

/** 登录层的会话分区。persist：本地存储落在用户数据目录下（Cookie 每次打开前清掉）。 */
const LOGIN_PARTITION = 'persist:jx-login';

/** 打开以后最多等这么久就显示，哪怕页面还没载完。 */
const REVEAL_FALLBACK_MS = 3000;

/** 外部链接打开限流：10 秒内最多 5 次，防止第三方企业 SSO 页循环 window.open 刷爆系统浏览器。 */
const EXTERNAL_OPEN_WINDOW_MS = 10_000;
const EXTERNAL_OPEN_MAX = 5;

/** 已经配过的会话（每个进程配一次）。 */
const prepared = new WeakSet();

/**
 * 只记协议和主机，不记路径和查询串（里面有 state、授权码之类）。
 * @param {string} url
 * @returns {string}
 */
function where(url) {
  try {
    const parsed = new URL(url);
    return parsed.host === '' ? parsed.protocol : `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '（不是合法地址）';
  }
}

/**
 * @typedef {object} LoginViewHooks
 * @property {(page: { kind: 'card' } | { kind: 'sso', host: string }) => void} onPage 主框架停在了平台的页面或企业 SSO 的页面
 * @property {() => void} onCallback 主框架开始跳到本机回调（视图已经藏起来了）
 * @property {(reason: string) => void} onFailed 视图打不开了（载入失败、渲染进程退出）
 * @property {() => void} onEscape 人在视图里按了 Esc
 * @property {(url: string) => void} openExternal 交给系统浏览器
 * @property {(line: string) => void} log
 */

class LoginView {
  /** @type {Electron.BrowserWindow} */
  #window;
  /** @type {string[]} */
  #origins;
  /** @type {string} */
  #userAgent;
  /** @type {LoginViewHooks} */
  #hooks;
  /** @type {boolean} */
  #popupMenus;
  /** @type {WebContentsView | undefined} */
  #view;
  /** @type {string | undefined} */
  #redirectUri;
  /** 主框架已经跳到这次的本机回调：之后不再显示。 */
  #atCallback = false;
  /** 每次打开与关闭都递增：跨异步清理存储时，旧的打开请求不会再挂载或覆盖新的视图。 */
  #openSeq = 0;
  /** 最近打开外部链接的时间戳，用来做简单限流。 */
  /** @type {number[]} */
  #externalOpens = [];
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #revealTimer;
  #onResize = () => { this.#layout(); };

  /**
   * @param {object} input
   * @param {Electron.BrowserWindow} input.window 主窗口
   * @param {string[]} input.origins 平台自己的源（login-layer.js 的 platformOrigins）
   * @param {string} input.userAgent 只含 ASCII 的 User-Agent
   * @param {LoginViewHooks} input.hooks
   * @param {boolean} [input.popupMenus] 右键时弹出菜单（自检时不弹，免得原生菜单卡住没人操作的窗口）
   */
  constructor({ window, origins, userAgent, hooks, popupMenus = true }) {
    this.#window = window;
    this.#origins = origins;
    this.#userAgent = userAgent;
    this.#hooks = hooks;
    this.#popupMenus = popupMenus;
  }

  /** 视图的 webContents；没开着是 undefined。只给自检看。 */
  get contents() {
    return this.#view?.webContents;
  }

  /** 登录层的会话：权限、下载、User-Agent 每个进程配一次。 */
  #session() {
    const ses = session.fromPartition(LOGIN_PARTITION);
    if (!prepared.has(ses)) {
      prepared.add(ses);
      ses.setUserAgent(this.#userAgent);
      ses.setPermissionRequestHandler((_contents, permission, callback) => {
        this.#hooks.log(`登录层：拒绝了权限请求：${permission}`);
        callback(false);
      });
      ses.setPermissionCheckHandler(() => false);
      ses.setDevicePermissionHandler(() => false);
      ses.on('will-download', (event) => {
        event.preventDefault();
        this.#hooks.log('登录层：拦下了一次下载');
      });
    }
    return ses;
  }

  /**
   * 打开授权页。每次打开都建新视图（重试时也不留上一页的 sessionStorage、历史记录或迟到的 load 事件）。
   * @param {string} url 授权地址（带 display=popup）
   * @param {string} redirectUri 这次登录的本机回调地址
   * @param {{ signal?: AbortSignal }} [options]
   * @returns {Promise<void>}
   */
  async open(url, redirectUri, options = {}) {
    const seq = ++this.#openSeq;
    const { signal } = options;
    this.#destroyView();
    const ses = this.#session();
    // 每次都是干净的登录：清 Cookie、HTTP 认证缓存与临时存储，只留本地存储（认证页靠它记「上次登录」）。
    await ses.clearStorageData({ storages: ['cookies', 'serviceworkers', 'cachestorage', 'indexdb'] });
    await ses.clearAuthCache();
    // 清理期间如果视图已被关闭、本次登录被取消、或有新的 open 顶替进来，直接退出，不再挂载视图。
    if (seq !== this.#openSeq || signal?.aborted || this.#window.isDestroyed()) return;
    this.#redirectUri = redirectUri;
    this.#atCallback = false;
    const view = this.#create(ses);
    // 先不显示，等这一页载完（见文件开头）。
    view.setVisible(false);
    clearTimeout(this.#revealTimer);
    this.#revealTimer = setTimeout(() => {
      if (this.#view === view) this.#reveal();
    }, REVEAL_FALLBACK_MS);
    this.#layout();
    // 载入失败由 did-fail-load 报上去；这里不等它，免得卡住登录状态机。
    view.webContents.loadURL(url).catch(() => {});
  }

  /** 显示视图并把键盘焦点给它。已经跳到回调、或者收掉了，就不显示。 */
  #reveal() {
    clearTimeout(this.#revealTimer);
    this.#revealTimer = undefined;
    if (this.#view === undefined || this.#atCallback || this.#view.webContents.isDestroyed()) return;
    this.#view.setVisible(true);
    this.#view.webContents.focus();
  }

  /** 简单滑动窗口限流，防止第三方页面循环 window.open 刷爆系统浏览器。 */
  #allowExternalOpen() {
    const now = Date.now();
    this.#externalOpens = this.#externalOpens.filter((ts) => now - ts < EXTERNAL_OPEN_WINDOW_MS);
    if (this.#externalOpens.length >= EXTERNAL_OPEN_MAX) return false;
    this.#externalOpens.push(now);
    return true;
  }

  /**
   * @param {Electron.Session} ses
   * @returns {WebContentsView}
   */
  #create(ses) {
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        webSecurity: true,
        safeDialogs: true,
        navigateOnDragDrop: false,
        spellcheck: false,
      },
    });
    // 透明底：底下启动页的背景透上来，认证页只画卡片。
    view.setBackgroundColor('#00000000');
    const contents = view.webContents;
    contents.setUserAgent(this.#userAgent);

    contents.setWindowOpenHandler(({ url }) => {
      if (this.#view !== view) return { action: 'deny' };
      if (!opensInBrowser(url)) {
        this.#hooks.log(`登录层：拦下了一个新窗口（${where(url)}）`);
      } else if (!this.#allowExternalOpen()) {
        this.#hooks.log(`登录层：打开外部链接过于频繁，已忽略（${where(url)}）`);
      } else {
        this.#hooks.openExternal(url);
      }
      return { action: 'deny' };
    });
    const guard = (/** @type {{ url: string, isMainFrame: boolean, preventDefault: () => void }} */ details) => {
      if (this.#view !== view) {
        details.preventDefault();
        return;
      }
      const decision = classifyNavigation({ url: details.url, origins: this.#origins, redirectUri: this.#redirectUri, mainFrame: details.isMainFrame });
      if (decision.kind === 'block') {
        details.preventDefault();
        this.#hooks.log(`登录层：拦下了一次跳转（${decision.reason}，${where(details.url)}）`);
        return;
      }
      if (decision.kind === 'callback') {
        // 先藏起来：回调页是给系统浏览器看的，窗口里由启动页说「正在登录…」。
        this.#atCallback = true;
        clearTimeout(this.#revealTimer);
        this.#revealTimer = undefined;
        view.setVisible(false);
        this.#hooks.onCallback();
      }
    };
    contents.on('will-frame-navigate', guard);
    contents.on('will-redirect', guard);
    contents.on('did-navigate', (_event, url) => {
      if (this.#view !== view) return;
      const decision = classifyNavigation({ url, origins: this.#origins, redirectUri: this.#redirectUri });
      if (decision.kind === 'platform') this.#hooks.onPage({ kind: 'card' });
      else if (decision.kind === 'sso') this.#hooks.onPage({ kind: 'sso', host: decision.host });
    });
    // 每一页载完都显示（第一页之后本来就显示着，只是把焦点再给它一次）。
    contents.on('did-finish-load', () => {
      if (this.#view !== view) return;
      this.#reveal();
    });
    contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      // -3 是被取消（跳转被拦、换了地址），不算失败；已经跳到本机回调之后也不再按载入失败处理。
      if (this.#view !== view || this.#atCallback || !isMainFrame || code === -3) return;
      this.#hooks.log(`登录层：页面没载入（${String(code)} ${description}，${where(url)}）`);
      this.#hooks.onFailed(description);
    });
    contents.on('render-process-gone', (_event, details) => {
      if (this.#view !== view || this.#atCallback) return;
      this.#hooks.log(`登录层：渲染进程退出：${details.reason}`);
      this.#hooks.onFailed(details.reason);
    });
    contents.on('before-input-event', (_event, input) => {
      if (this.#view !== view) return;
      if (input.type === 'keyDown' && input.key === 'Escape' && !input.isAutoRepeat && !input.control && !input.meta && !input.alt) {
        this.#hooks.onEscape();
      }
    });
    contents.on('context-menu', (_event, params) => {
      if (this.#view !== view || this.#window.isDestroyed()) return;
      const template = contextMenuTemplate(params);
      if (template.length === 0 || !this.#popupMenus) return;
      Menu.buildFromTemplate(/** @type {Electron.MenuItemConstructorOptions[]} */ (template)).popup({ window: this.#window });
    });

    this.#window.contentView.addChildView(view);
    this.#window.on('resize', this.#onResize);
    this.#view = view;
    return view;
  }

  #layout() {
    if (this.#view === undefined || this.#window.isDestroyed()) return;
    const [width, height] = this.#window.getContentSize();
    this.#view.setBounds(viewBounds({ width, height }));
  }

  #destroyView() {
    const view = this.#view;
    this.#view = undefined;
    this.#redirectUri = undefined;
    this.#atCallback = false;
    clearTimeout(this.#revealTimer);
    this.#revealTimer = undefined;
    if (view === undefined) return;
    if (!this.#window.isDestroyed()) {
      this.#window.off('resize', this.#onResize);
      this.#window.contentView.removeChildView(view);
    }
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }

  /** 把视图收掉，同时作废正在清理存储的打开请求。没开着时只作废在途打开。 */
  close() {
    this.#openSeq += 1;
    this.#destroyView();
  }
}

module.exports = { LOGIN_PARTITION, LoginView };
