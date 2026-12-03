'use strict';

/**
 * 登录状态机：没登录、正在登录、已登录，以及它们之间怎么走。不依赖 Electron。
 *
 * 令牌的规矩都在这里落实：
 *   - 访问令牌、身份令牌里的声明只在这个对象里（主进程内存）；对外只给展示用的信息（view）。
 *   - 唯一的例外是 accessTokenForBroker：只给同在主进程里的本机模型中转（src/model-broker.js），
 *     由中转加在发往平台网关的请求上。令牌不进任何进程间通信，不交给 DSH，不写日志；
 *     DSH 拿到的只是一张只在本机、只对这一次运行有效的票据。
 *   - 刷新令牌交给 store 加密落盘；store 存不了时只留在内存，view.persisted 为 false。
 *   - 刷新令牌是轮换的：同一时刻只发一个续期请求，新令牌一到手先写回再做别的。
 *   - 平台明确拒绝（过期、被吊销、账号停用）就清掉本机的令牌、回到没登录；一时连不上不清，下次再试。
 *   - 日志里只写结果和错误码，不写令牌、授权码和授权地址。
 */

const { EventEmitter } = require('node:events');

const { AccountError, isRejection } = require('./errors');
const { startLoopback } = require('./loopback');
const { discover, buildAuthorizeUrl, readCallback, exchangeCode, refreshTokens, revokeToken, readIdToken } = require('./oidc');
const { createPkce, randomToken } = require('./pkce');
const { identityFromClaims, fetchWorkspace } = require('./profile');

/** 等浏览器回调的最长时间。登录页上可能要输验证码、扫码，留得宽一些。 */
const LOGIN_TIMEOUT_MS = 10 * 60_000;
/** 访问令牌到期前多久续期。 */
const RENEW_AHEAD_MS = 60_000;
/** 两次续期之间最少隔多久（平台给的有效期再短也不至于连着打）。 */
const MIN_RENEW_DELAY_MS = 30_000;
/** 续期一时不成时重试的间隔：从 30 秒起每次翻倍，封顶 5 分钟。 */
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 5 * 60_000;
/** 启动时静默换令牌，每一步最多等这么久，不让连不上平台的启动拖太长。 */
const RESTORE_STEP_TIMEOUT_MS = 8_000;

/**
 * @typedef {'unconfigured' | 'signedOut' | 'signingIn' | 'signedIn'} AccountStatus
 *
 * @typedef {object} AccountView 给界面的信息。里面没有令牌，也没有平台上的各种编号。
 * @property {boolean} configured 有没有配置平台地址
 * @property {AccountStatus} status
 * @property {string | null} name 登录的人的显示名
 * @property {string | null} workspace 工作空间（租户）的名字
 * @property {boolean} persisted 登录状态有没有存到本机（false：只保留到退出应用）
 * @property {null | 'offline' | 'expired'} reason 没登录的原因：连不上平台没法确认；上次的登录已失效
 *
 * @callback Opener 打开授权地址。返回以后状态机接着等本机回调；抛错就当这次登录没成。
 * @param {string} authorizeUrl 授权地址（里面有 state、nonce 和 PKCE 挑战，不要写进日志）
 * @param {{ redirectUri: string, signal: AbortSignal }} info redirectUri：这次的本机回调地址；signal：这次登录被取消时触发
 * @returns {Promise<void> | void}
 *
 * @typedef {object} SignInOptions
 * @property {Opener} [open] 这一次怎么打开授权地址；不给就用系统浏览器（构造时的 openBrowser）
 * @property {import('./oidc').Display} [display] 系统浏览器默认 page，嵌入式窗口可指定 popup
 */

class AccountSession extends EventEmitter {
  /** @type {import('./platform-config').PlatformConfig | null} */
  #config;
  /** @type {import('./token-store').TokenStore} */
  #store;
  /** @type {typeof fetch} */
  #fetch;
  /** @type {Opener} */
  #openBrowser;
  /** @type {(line: string) => void} */
  #log;
  /** @type {() => number} */
  #now;
  /** @type {import('./loopback').PageText} */
  #pageText;
  /** @type {string | undefined} */
  #openAppUrl;
  /** @type {(() => void) | undefined} */
  #onOpenApp;
  /** @type {number | undefined} */
  #openGraceMs;
  /** @type {Awaited<ReturnType<typeof startLoopback>> | undefined} */
  #handoff;
  /** @type {number} */
  #loginTimeoutMs;
  /** @type {{ set: (fn: () => void, ms: number) => unknown, clear: (handle: unknown) => void }} */
  #timers;

  /** @type {AccountStatus} */
  #status;
  /** @type {null | 'offline' | 'expired'} */
  #reason = null;
  /** @type {import('./oidc').Metadata | undefined} */
  #metadata;
  /** 手里最新的刷新令牌。 */
  /** @type {string | undefined} */
  #refreshToken;
  /** @type {{ token: string, expiresAt: number } | undefined} */
  #access;
  /** @type {{ subject: string, name: string | null, tenantId: string | null } | undefined} */
  #identity;
  /** @type {string | null} */
  #workspace = null;
  #persisted = false;

  /** @type {{ promise: Promise<AccountView>, controller: AbortController } | undefined} */
  #signIn;
  /** @type {Promise<void> | undefined} */
  #refreshing;
  /** @type {unknown} */
  #timer;
  #retries = 0;
  #lastView = '';
  #disposed = false;
  #disposeController = new AbortController();

  /**
   * @param {object} input
   * @param {import('./platform-config').PlatformConfig | null} input.config 没配置平台地址时是 null
   * @param {import('./token-store').TokenStore} input.store
   * @param {typeof fetch} input.fetch
   * @param {Opener} input.openBrowser 用系统浏览器打开授权地址（signIn 不另给 open 时用它）
   * @param {import('./loopback').PageText} input.pageText 浏览器回调页上的文字
   * @param {string} [input.openAppUrl] 打包版登录成功页上「打开客户端」按钮用的协议地址（如 jiangxin://open）
   * @param {() => void} [input.onOpenApp] 开发期登录成功页上点「打开客户端」时的本机唤起回调
   * @param {number} [input.openGraceMs] 开发期保留 /open 唤起端口的宽限时长（毫秒）
   * @param {(line: string) => void} [input.log]
   * @param {() => number} [input.now]
   * @param {number} [input.loginTimeoutMs]
   * @param {{ set: (fn: () => void, ms: number) => unknown, clear: (handle: unknown) => void }} [input.timers]
   */
  constructor({ config, store, fetch: fetchImpl, openBrowser, pageText, openAppUrl, onOpenApp, openGraceMs, log = () => {}, now = Date.now, loginTimeoutMs = LOGIN_TIMEOUT_MS, timers }) {
    super();
    this.#config = config;
    this.#store = store;
    this.#fetch = fetchImpl;
    this.#openBrowser = openBrowser;
    this.#pageText = pageText;
    this.#openAppUrl = openAppUrl;
    this.#onOpenApp = onOpenApp;
    this.#openGraceMs = openGraceMs;
    this.#log = log;
    this.#now = now;
    this.#loginTimeoutMs = loginTimeoutMs;
    this.#timers = timers ?? {
      set: (fn, ms) => {
        const handle = setTimeout(fn, ms);
        // 续期的定时器不该拦着进程退出。
        handle.unref?.();
        return handle;
      },
      clear: (handle) => clearTimeout(/** @type {NodeJS.Timeout} */ (handle)),
    };
    this.#status = config === null ? 'unconfigured' : 'signedOut';
    this.#lastView = JSON.stringify(this.view);
  }

  /** @returns {AccountView} */
  get view() {
    const signedIn = this.#status === 'signedIn';
    return {
      configured: this.#config !== null,
      status: this.#status,
      name: signedIn ? this.#identity?.name ?? null : null,
      workspace: signedIn ? this.#workspace : null,
      persisted: signedIn ? this.#persisted : false,
      reason: this.#status === 'signedOut' ? this.#reason : null,
    };
  }

  /** 这份令牌属于哪个发行方、哪个客户端。 */
  get #owner() {
    const config = /** @type {import('./platform-config').PlatformConfig} */ (this.#config);
    return { issuer: config.issuer, clientId: config.clientId };
  }

  /** 状态或展示信息变了就通知一次。 */
  #notify() {
    const view = this.view;
    const serialized = JSON.stringify(view);
    if (serialized === this.#lastView) return;
    this.#lastView = serialized;
    this.emit('change', view);
  }

  /**
   * @param {AccountStatus} status
   * @param {null | 'offline' | 'expired'} [reason]
   */
  #become(status, reason = null) {
    this.#status = status;
    this.#reason = reason;
    this.#notify();
  }

  /** 清掉本机的全部登录状态：磁盘上的刷新令牌和内存里的令牌。 */
  #forget() {
    this.#timers.clear(this.#timer);
    this.#timer = undefined;
    this.#retries = 0;
    this.#store.clear();
    this.#refreshToken = undefined;
    this.#access = undefined;
    this.#identity = undefined;
    this.#workspace = null;
    this.#persisted = false;
  }

  /**
   * @param {{ signal?: AbortSignal, timeoutMs?: number }} [options]
   * @returns {Promise<import('./oidc').Metadata>}
   */
  async #discover({ signal, timeoutMs } = {}) {
    if (this.#metadata === undefined) {
      this.#metadata = await discover({ issuer: /** @type {any} */ (this.#config).issuer, fetch: this.#fetch, signal, timeoutMs });
    }
    return this.#metadata;
  }

  /**
   * 用手里的刷新令牌换一组新的。同一时刻只有一个请求在路上：平台的刷新令牌用过即作废，
   * 两个请求带同一个令牌，后到的那个会被当成盗用，整条登录都会被吊销。
   * @param {{ signal?: AbortSignal, timeoutMs?: number }} [options]
   * @returns {Promise<void>}
   */
  #refresh(options = {}) {
    if (this.#refreshing !== undefined) return this.#refreshing;
    const run = async () => {
      const used = this.#refreshToken;
      if (used === undefined) throw new AccountError('rejected', '没有可用的刷新令牌', { detail: 'invalid_grant' });
      const metadata = await this.#discover(options);
      const tokens = await refreshTokens({ metadata, clientId: this.#owner.clientId, refreshToken: used, fetch: this.#fetch, ...options });
      // 轮换：新的刷新令牌一到手先记下并写回，再做别的。旧的已经作废，丢了新的就只能重新登录。
      const next = tokens.refreshToken ?? used;
      this.#refreshToken = next;
      this.#persisted = this.#store.save(this.#owner, next);
      this.#access = { token: tokens.accessToken, expiresAt: this.#now() + tokens.expiresIn * 1000 };
      if (tokens.idToken !== undefined) {
        const identity = identityFromClaims(readIdToken(tokens.idToken, { ...this.#owner, issuer: metadata.issuer, now: this.#now() }));
        if (this.#identity !== undefined && identity.subject !== this.#identity.subject) {
          throw new AccountError('bad_response', '续期后身份令牌里的主体变了');
        }
        this.#identity = identity;
      } else if (this.#identity === undefined) {
        throw new AccountError('bad_response', '续期的答复里没有身份令牌');
      }
    };
    this.#refreshing = run().finally(() => {
      this.#refreshing = undefined;
    });
    return this.#refreshing;
  }

  /** 问一次工作空间的名字。问不到只记一笔，不影响登录状态；没有工作空间的身份不问。 */
  async #loadWorkspace() {
    if (this.#disposed || this.#identity === undefined || this.#access === undefined) return;
    const { name, status } = await fetchWorkspace({
      gateway: /** @type {any} */ (this.#config).gateway,
      accessToken: this.#access.token,
      tenantId: this.#identity.tenantId,
      fetch: this.#fetch,
      signal: this.#disposeController.signal,
    });
    if (this.#disposed) return;
    this.#workspace = name;
    if (name === null && status !== 'no_tenant') this.#log(`登录：没有取到工作空间的名字（${String(status)}）`);
  }

  /** 定下一次续期。 */
  #schedule() {
    this.#timers.clear(this.#timer);
    if (this.#disposed || this.#access === undefined) return;
    const delay = Math.max(MIN_RENEW_DELAY_MS, this.#access.expiresAt - this.#now() - RENEW_AHEAD_MS);
    this.#timer = this.#timers.set(() => { void this.#renew(); }, delay);
  }

  /** 运行中的续期：访问令牌快到期时换一组新的。 */
  async #renew() {
    if (this.#status !== 'signedIn') return;
    try {
      await this.#refresh();
      if (this.#status !== 'signedIn') return;
      this.#retries = 0;
      if (this.#workspace === null) await this.#loadWorkspace();
      this.#notify();
      this.#schedule();
    } catch (error) {
      if (this.#status !== 'signedIn') return;
      const code = error instanceof AccountError ? error.detail ?? error.code : 'unknown';
      if (isRejection(error)) {
        // 过期、被吊销、账号停用或被移出工作空间：清掉，回到没登录。
        this.#log(`登录已失效（${code}），回到未登录`);
        this.#forget();
        this.#become('signedOut', 'expired');
        return;
      }
      const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** this.#retries);
      this.#retries += 1;
      this.#log(`续期没有成功（${code}），${String(Math.round(delay / 1000))} 秒后再试`);
      this.#timers.clear(this.#timer);
      this.#timer = this.#timers.set(() => { void this.#renew(); }, delay);
    }
  }

  /**
   * 当前可用的访问令牌。只给本机模型中转（src/model-broker.js）用，别处不要调：
   * 令牌不出主进程，不进任何进程间通信，不交给 DSH，不写日志。
   *
   *   - 没登录（包括没配置平台地址、正在登录）给 null。
   *   - 离到期不到一分钟（RENEW_AHEAD_MS）时先续期，给新的。
   *   - rejected：刚被平台拒掉（401）的那一个。手里的还是它就续期一次，给新的；已经换过了就直接给现在的。
   *   - 同时来的几次调用合用一次续期（刷新令牌是轮换的，同一时刻只能有一个续期请求在路上）。
   *   - 续期被平台明确拒绝：和到点续期一样清掉、回到没登录，给 null。
   *     一时连不上：手里的令牌还没过期、也不是被拒的那个就照给，不然抛错（中转据此答「暂时连不上平台」）。
   * @param {{ rejected?: string }} [options]
   * @returns {Promise<string | null>}
   * @throws {AccountError} 一时拿不到可用的令牌
   */
  async accessTokenForBroker({ rejected } = {}) {
    if (this.#config === null || this.#status !== 'signedIn' || this.#access === undefined) return null;
    const access = this.#access;
    const stale = access.expiresAt - this.#now() <= RENEW_AHEAD_MS || (rejected !== undefined && rejected === access.token);
    if (!stale) return access.token;
    try {
      await this.#refresh();
    } catch (error) {
      if (this.#status !== 'signedIn') return null;
      const code = error instanceof AccountError ? error.detail ?? error.code : 'unknown';
      if (isRejection(error)) {
        this.#log(`登录已失效（${code}），回到未登录`);
        this.#forget();
        this.#become('signedOut', 'expired');
        return null;
      }
      this.#log(`为模型请求续期没有成功（${code}）`);
      // 只照给续期之前手里的那一个（续期半路换了令牌又出错的，不给）。
      if (this.#access === access && access.token !== rejected && access.expiresAt > this.#now()) return access.token;
      throw new AccountError('unavailable', '续期没有成功，暂时没有可用的访问令牌', { cause: error });
    }
    if (this.#status !== 'signedIn' || this.#access === undefined) return null;
    // 换了新令牌：到点续期按新的到期时间重新定。
    this.#retries = 0;
    this.#notify();
    this.#schedule();
    return this.#access.token;
  }

  /** 已经拿到有效的令牌之后的收尾：取工作空间、切到已登录、定续期。 */
  async #finishSignedIn() {
    await this.#loadWorkspace();
    if (this.#disposed) return;
    this.#become('signedIn');
    this.#schedule();
  }

  /**
   * 启动时调用一次：本机存着刷新令牌就静默换一次。
   * 换成了是已登录；平台明确拒绝就清掉、回到没登录；一时连不上不清，状态是没登录（reason 为 offline）。
   * @returns {Promise<AccountView>}
   */
  async restore() {
    if (this.#disposed || this.#config === null || this.#status !== 'signedOut' || this.#signIn !== undefined) return this.view;
    const stored = this.#refreshToken ?? this.#store.load(this.#owner);
    if (stored === null) return this.view;
    this.#refreshToken = stored;
    try {
      await this.#refresh({ timeoutMs: RESTORE_STEP_TIMEOUT_MS, signal: this.#disposeController.signal });
      if (this.#disposed || this.#signIn !== undefined) return this.view;
      await this.#finishSignedIn();
      if (!this.#disposed) this.#log('登录：用本机存着的登录状态恢复了登录');
    } catch (error) {
      if (this.#disposed || this.#signIn !== undefined) return this.view;
      const code = error instanceof AccountError ? error.detail ?? error.code : 'unknown';
      if (isRejection(error)) {
        this.#log(`登录：本机存着的登录状态已失效（${code}），已清掉`);
        this.#forget();
        this.#become('signedOut', 'expired');
      } else {
        this.#log(`登录：没能确认登录状态（${code}），本机存着的先留着`);
        this.#become('signedOut', 'offline');
      }
    }
    return this.view;
  }

  /**
   * 登录：走授权码加 PKCE，回调落在临时开的本机端口上。
   * 正在登录时再调用，拿到的是同一次登录的结果（这一次的选项不起作用）。
   *
   * 打开授权地址的方式按次选：不给 open 就用构造时给的 openBrowser（系统浏览器）；
   * 也可按次传自定义 open 与 display。其余流程（PKCE、本机回调、换令牌、落盘）都一样。
   * 已经登录时什么都不做（要换工作空间就先退出，再登录时选）。
   * @param {SignInOptions} [options]
   * @returns {Promise<AccountView>}
   * @throws {AccountError}
   */
  signIn(options = {}) {
    if (this.#config === null) return Promise.reject(new AccountError('not_configured', '没有配置平台地址'));
    if (this.#disposed) return Promise.reject(new AccountError('cancelled', '登录服务已关闭'));
    if (this.#status === 'signedIn') return Promise.resolve(this.view);
    if (this.#signIn !== undefined) return this.#signIn.promise;
    const controller = new AbortController();
    /** @type {{ promise: Promise<AccountView>, controller: AbortController }} */
    const entry = { promise: /** @type {any} */ (undefined), controller };
    this.#signIn = entry;
    this.#status = 'signingIn';
    this.#reason = null;
    const promise = this.#runSignIn(controller.signal, {
      open: options.open ?? this.#openBrowser,
      display: options.display ?? 'page',
    }).finally(() => {
      if (this.#signIn === entry) this.#signIn = undefined;
    });
    entry.promise = promise;
    // 先登记 #signIn 再发 change 事件，避免监听里同步调 signIn()/cancelSignIn() 重入或落空。
    this.#notify();
    return promise;
  }

  /**
   * @param {AbortSignal} signal
   * @param {{ open: Opener, display: import('./oidc').Display | undefined }} how
   * @returns {Promise<AccountView>}
   */
  async #runSignIn(signal, { open, display }) {
    const config = /** @type {import('./platform-config').PlatformConfig} */ (this.#config);
    /** @type {Awaited<ReturnType<typeof startLoopback>> | undefined} */
    let loopback;
    try {
      // 让 signIn() 先完成 #signIn 登记与同步 change 通知，再进入异步步骤。
      await Promise.resolve();
      if (signal.aborted || this.#disposed) throw new AccountError('cancelled', '登录被取消了');
      const metadata = await this.#discover({ signal });

      // 手里还有没确认过的刷新令牌（上次启动时连不上平台）：先用它试，成了就不用开浏览器。
      if (this.#refreshToken !== undefined) {
        try {
          await this.#refresh({ signal });
          await this.#finishSignedIn();
          return this.view;
        } catch (error) {
          if (!isRejection(error)) throw error;
          this.#forget();
        }
      }

      await this.#closeHandoff();
      if (signal.aborted || this.#disposed) throw new AccountError('cancelled', '登录被取消了');
      loopback = await startLoopback({
        ports: config.loopbackPorts,
        path: config.redirectPath,
        pageText: this.#pageText,
        openUrl: this.#openAppUrl,
        onOpen: this.#onOpenApp,
        openGraceMs: this.#openGraceMs,
      });
      if (signal.aborted || this.#disposed) throw new AccountError('cancelled', '登录被取消了');
      const pkce = createPkce();
      const state = randomToken();
      const nonce = randomToken();
      const authorizeUrl = buildAuthorizeUrl({
        metadata,
        clientId: config.clientId,
        redirectUri: loopback.redirectUri,
        scopes: config.scopes,
        state,
        nonce,
        challenge: pkce.challenge,
        display,
      });
      // 先开始等，再打开授权地址：回调来得再快也不会落空。
      const pending = loopback.waitForCallback({ state, timeoutMs: this.#loginTimeoutMs, signal });
      pending.catch(() => {});
      this.#log(`登录：在本机 ${String(loopback.port)} 端口等回调，交给${open === this.#openBrowser ? '系统浏览器' : '自定义打开方式'}`);
      await open(authorizeUrl, { redirectUri: loopback.redirectUri, signal });

      const callback = await pending;
      try {
        const code = readCallback(callback.params, metadata);
        const tokens = await exchangeCode({
          metadata, clientId: config.clientId, code, redirectUri: loopback.redirectUri, verifier: pkce.verifier, fetch: this.#fetch, signal,
        });
        this.#acceptLogin(tokens, metadata, nonce);
      } catch (error) {
        // 人在浏览器的确认页上点了「拒绝」：浏览器里那一页照实说「已拒绝」，不说成出了错。
        callback.respond(error instanceof AccountError && error.code === 'denied' ? 'denied' : 'failed');
        throw error;
      }
      // 先让浏览器那一页落定，再去问工作空间的名字。
      callback.respond('done');
      await this.#finishSignedIn();
      if (!this.#disposed) this.#log(`登录：成功${this.#persisted ? '' : '（系统钥匙串不可用，登录状态只保留到退出应用）'}`);
      return this.view;
    } catch (error) {
      const failure = error instanceof AccountError ? error : new AccountError('unavailable', '登录时出了意外的错误', { cause: error });
      this.#log(`登录：没有成功（${failure.detail ?? failure.code}）`);
      if (!this.#disposed && this.#status === 'signingIn') this.#become('signedOut', this.#refreshToken === undefined ? null : 'offline');
      throw failure;
    } finally {
      if (!this.#disposed && loopback !== undefined && loopback.hasHandoff()) {
        // 开发期成功页保留极短时间的本机 /open 唤起窗口；下次登录、退出或应用退出时立即关闭。
        this.#handoff = loopback;
      } else {
        // 不管成没成、已销毁或打包版走 jiangxin://open，本机的回调端口都立即关掉。
        await loopback?.close();
      }
    }
  }

  async #closeHandoff() {
    const previous = this.#handoff;
    this.#handoff = undefined;
    await previous?.close();
  }

  /**
   * 收下换码得到的令牌：先核身份令牌，核过了才记下、落盘。
   * @param {import('./oidc').TokenSet} tokens
   * @param {import('./oidc').Metadata} metadata
   * @param {string} nonce
   */
  #acceptLogin(tokens, metadata, nonce) {
    try {
      if (tokens.idToken === undefined || tokens.refreshToken === undefined) {
        throw new AccountError('bad_response', '换码的答复里缺少身份令牌或刷新令牌');
      }
      this.#identity = identityFromClaims(readIdToken(tokens.idToken, { ...this.#owner, issuer: metadata.issuer, nonce, now: this.#now() }));
    } catch (error) {
      // 这组令牌不用了；刷新令牌顺手让平台作废，成不成都不影响结果。
      if (tokens.refreshToken !== undefined) {
        void revokeToken({ metadata, clientId: this.#owner.clientId, token: tokens.refreshToken, fetch: this.#fetch }).catch(() => {});
      }
      throw error;
    }
    this.#refreshToken = tokens.refreshToken;
    this.#access = { token: tokens.accessToken, expiresAt: this.#now() + tokens.expiresIn * 1000 };
    this.#persisted = this.#store.save(this.#owner, tokens.refreshToken);
  }

  /** 取消正在进行的登录。没有在登录时什么都不做。 */
  cancelSignIn() {
    this.#signIn?.controller.abort();
  }

  /**
   * 退出登录：先清本机（磁盘上的刷新令牌、内存里的令牌），再让平台吊销刷新令牌。
   * 平台一侧没成（连不上、没有吊销端点）不影响本机已经退出。
   * @param {{ onLocalSignedOut?: () => void }} [options] 本机凭据清完、状态切回未登录后的即时通知（不等远端吊销）
   * @returns {Promise<{ revoked: boolean }>} revoked：平台确认吊销了
   */
  async signOut({ onLocalSignedOut } = {}) {
    if (this.#config === null) {
      onLocalSignedOut?.();
      return { revoked: false };
    }
    this.cancelSignIn();
    await this.#signIn?.promise.catch(() => {});
    await this.#closeHandoff();
    // 等在路上的续期落定：它可能刚换回一个新的刷新令牌，要吊销的是最新的那个。
    await this.#refreshing?.catch(() => {});
    const token = this.#refreshToken ?? this.#store.load(this.#owner) ?? undefined;
    this.#forget();
    this.#become('signedOut');
    onLocalSignedOut?.();
    if (token === undefined) return { revoked: false };
    try {
      const metadata = await this.#discover();
      const revoked = await revokeToken({ metadata, clientId: this.#owner.clientId, token, fetch: this.#fetch });
      this.#log(revoked ? '退出登录：本机已清，平台已吊销刷新令牌' : '退出登录：本机已清；平台没有吊销端点');
      return { revoked };
    } catch (error) {
      const code = error instanceof AccountError ? error.detail ?? error.code : 'unknown';
      this.#log(`退出登录：本机已清；平台一侧的吊销没有成功（${code}）`);
      return { revoked: false };
    }
  }

  /** 应用退出时调用：停掉续期的定时器，收掉正在进行的登录（连同本机的回调端口）。本机存着的登录状态不动。 */
  dispose() {
    this.#disposed = true;
    this.#disposeController.abort();
    this.#timers.clear(this.#timer);
    this.#timer = undefined;
    this.cancelSignIn();
    void this.#closeHandoff();
  }
}

module.exports = { AccountSession, LOGIN_TIMEOUT_MS, RENEW_AHEAD_MS, MIN_RENEW_DELAY_MS, RETRY_BASE_MS, RETRY_MAX_MS };
