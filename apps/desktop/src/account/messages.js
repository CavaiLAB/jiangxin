'use strict';

/**
 * 登录这一块的界面文字，中文、英文各一套。不依赖 Electron。
 *
 * 壳里按系统语言挑（中文系统用中文，其余用英文）；浏览器里的回调页按浏览器的语言偏好挑。
 * 两套的键必须一一对应，测试里核。
 */

const MESSAGES = Object.freeze({
  zh: Object.freeze({
    // 欢迎页（没登录时的启动页）
    welcomeTitle: '你好，我是匠心',
    welcomeLead: '企业级的 AI 原生平台',
    welcomeChipAsk: '说清要什么',
    welcomeChipBuild: '落成可运行的系统',
    welcomeChipImprove: '在反馈里继续改进',
    // 启动页上的登录入口
    gateSignIn: '登录',
    gateSkip: '先不登录，直接进入',
    gateWaiting: '已在浏览器里打开登录页。请在浏览器里登录并点「允许」，完成后会自动回到这里。',
    gateCancel: '取消',
    gateOffline: '连不上平台，暂时没法确认登录状态。',
    gateExpired: '上次的登录已失效，请重新登录。',
    // 欢迎页底部的服务条款与隐私政策
    welcomeTermsLead: '登录即表示已阅读并同意',
    welcomeTermsService: '服务条款',
    welcomeTermsAnd: '和',
    welcomeTermsPrivacy: '隐私政策',
    // 应用菜单
    menuAccount: '账号',
    menuNotConfigured: '没有配置平台地址',
    menuSignIn: '登录…',
    menuSigningIn: '正在登录…',
    menuCancelSignIn: '取消登录',
    menuSignedIn: '已登录',
    menuWorkspace: '工作空间：{workspace}',
    menuNotPersisted: '登录状态只保留到退出应用（系统钥匙串不可用）',
    menuSignOut: '退出登录',
    // 关于窗口
    aboutAccountLine: '账号：{account}',
    aboutSignedOut: '未登录',
    aboutNotConfigured: '没有配置平台地址',
    accountWithWorkspace: '{name}（{workspace}）',
    // 对话框
    notPersistedTitle: '登录状态不会保存',
    notPersistedDetail: '系统钥匙串现在用不了，这次登录只保留到退出应用，下次启动要重新登录。',
    // 错误
    errorNotConfigured: '这个安装包没有配置平台地址。',
    errorUnavailable: '连不上平台，请检查网络后再试。',
    errorNoPort: '本机用来接收登录结果的端口都被占用了，请关掉占用它们的程序后再试。',
    errorCancelled: '登录已取消。',
    errorTimeout: '等了很久没有收到登录结果，请重新登录。',
    errorIssuerMismatch: '登录结果不是配置的平台给出的，已拒收。',
    errorDenied: '这次登录在确认页上被拒绝了。要登录，请重新登录，并在确认页上点「允许」。',
    errorRejected: '平台没有接受这次登录（{detail}）。',
    errorBadResponse: '平台的答复不完整，没能完成登录。',
    // 浏览器里的回调页
    pageBrandName: '{shortProduct}',
    pageDoneTitle: '登录成功',
    pageDoneBody: '请返回 {shortProduct} 继续使用',
    pageDoneOpen: '打开 {shortProduct}',
    pageFailedTitle: '登录没有成功',
    pageFailedBody: '请返回 {shortProduct} 重试。',
    pageDeniedTitle: '已拒绝这次登录',
    pageDeniedBody: '{shortProduct}没有登录。可以关掉这个页面；要登录，请返回{shortProduct}重新点「登录」。',
    pageStaleTitle: '这个登录请求已失效',
    pageStaleBody: '请返回{shortProduct}重新点「登录」。',
  }),
  en: Object.freeze({
    welcomeTitle: 'Hi, I’m Jiangxin',
    welcomeLead: 'An enterprise-grade, AI-native platform',
    welcomeChipAsk: 'Describe what you need',
    welcomeChipBuild: 'Get a running system',
    welcomeChipImprove: 'Keep improving on feedback',
    gateSignIn: 'Sign in',
    gateSkip: 'Continue without signing in',
    gateWaiting: 'The sign-in page is open in your browser. Sign in and choose Allow there; you will come back here automatically when it is done.',
    gateCancel: 'Cancel',
    gateOffline: 'Cannot reach the platform, so your sign-in could not be confirmed.',
    gateExpired: 'Your previous sign-in has expired. Please sign in again.',
    welcomeTermsLead: 'By signing in, you agree to the',
    welcomeTermsService: 'Terms of Service',
    welcomeTermsAnd: 'and',
    welcomeTermsPrivacy: 'Privacy Policy',
    menuAccount: 'Account',
    menuNotConfigured: 'No platform address configured',
    menuSignIn: 'Sign In…',
    menuSigningIn: 'Signing in…',
    menuCancelSignIn: 'Cancel Sign-In',
    menuSignedIn: 'Signed in',
    menuWorkspace: 'Workspace: {workspace}',
    menuNotPersisted: 'Sign-in is kept only until you quit (system keychain unavailable)',
    menuSignOut: 'Sign Out',
    aboutAccountLine: 'Account: {account}',
    aboutSignedOut: 'Not signed in',
    aboutNotConfigured: 'No platform address configured',
    accountWithWorkspace: '{name} ({workspace})',
    notPersistedTitle: 'Sign-in will not be saved',
    notPersistedDetail: 'The system keychain is unavailable, so this sign-in is kept only until you quit. You will need to sign in again next time.',
    errorNotConfigured: 'This build has no platform address configured.',
    errorUnavailable: 'Cannot reach the platform. Check your network and try again.',
    errorNoPort: 'Every local port reserved for receiving the sign-in result is in use. Close the programs using them and try again.',
    errorCancelled: 'Sign-in was cancelled.',
    errorTimeout: 'No sign-in result arrived in time. Please sign in again.',
    errorIssuerMismatch: 'The sign-in result did not come from the configured platform and was rejected.',
    errorDenied: 'This sign-in was denied on the confirmation page. To sign in, sign in again and choose Allow on the confirmation page.',
    errorRejected: 'The platform did not accept this sign-in ({detail}).',
    errorBadResponse: 'The platform returned an incomplete response, so sign-in could not finish.',
    pageBrandName: 'Jiangxin',
    pageDoneTitle: 'Signed in',
    pageDoneBody: 'Please return to Jiangxin to continue',
    pageDoneOpen: 'Open Jiangxin',
    pageFailedTitle: 'Sign-in did not complete',
    pageFailedBody: 'Please return to Jiangxin and try again.',
    pageDeniedTitle: 'Sign-in denied',
    pageDeniedBody: 'Jiangxin was not signed in. You can close this page. To sign in, return to Jiangxin and choose “Sign in” again.',
    pageStaleTitle: 'This sign-in request is no longer valid',
    pageStaleBody: 'Please return to Jiangxin and choose “Sign in” again.',
  }),
});

/**
 * @typedef {'zh' | 'en'} Lang
 * @typedef {keyof typeof MESSAGES.zh} MessageKey
 */

/**
 * 系统语言是中文就用中文，其余用英文；取不到按中文。
 * @param {string | undefined} locale 比如 zh-CN、en-US
 * @returns {Lang}
 */
function pickLang(locale) {
  if (locale === undefined || locale.trim() === '') return 'zh';
  return /^zh\b/i.test(locale.trim()) ? 'zh' : 'en';
}

/**
 * @param {Lang} lang
 * @param {MessageKey} key
 * @param {Record<string, string>} [values] 替换 {名字} 用的值
 * @returns {string}
 */
function t(lang, key, values = {}) {
  return MESSAGES[lang][key].replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}

/** 错误码到文案的对应。 */
const ERROR_KEYS = Object.freeze({
  not_configured: 'errorNotConfigured',
  unavailable: 'errorUnavailable',
  no_port: 'errorNoPort',
  cancelled: 'errorCancelled',
  timeout: 'errorTimeout',
  issuer_mismatch: 'errorIssuerMismatch',
  denied: 'errorDenied',
  rejected: 'errorRejected',
  bad_response: 'errorBadResponse',
});

/**
 * 登录失败时给人看的一句话。
 * @param {Lang} lang
 * @param {unknown} error
 * @returns {string}
 */
function errorText(lang, error) {
  const code = /** @type {{ code?: unknown }} */ (error)?.code;
  const detail = /** @type {{ detail?: unknown }} */ (error)?.detail;
  const key = typeof code === 'string' && Object.hasOwn(ERROR_KEYS, code) ? ERROR_KEYS[/** @type {keyof typeof ERROR_KEYS} */ (code)] : 'errorUnavailable';
  return t(lang, /** @type {MessageKey} */ (key), { detail: typeof detail === 'string' ? detail : '' });
}

/**
 * 一行字说清登录的是谁：「账号：名字（工作空间）」；没登录时说没登录。给关于窗口用。
 * @param {Lang} lang
 * @param {import('./session').AccountView} view
 * @returns {string}
 */
function accountLine(lang, view) {
  const line = (/** @type {string} */ account) => t(lang, 'aboutAccountLine', { account });
  if (!view.configured) return line(t(lang, 'aboutNotConfigured'));
  if (view.status !== 'signedIn') return line(t(lang, 'aboutSignedOut'));
  const name = view.name ?? t(lang, 'menuSignedIn');
  return line(view.workspace === null ? name : t(lang, 'accountWithWorkspace', { name, workspace: view.workspace }));
}

/**
 * 浏览器回调页上的文字。
 * @param {string} productName
 * @param {string} [shortProductName]
 * @returns {import('./loopback').PageText}
 */
function callbackPageText(productName, shortProductName = '匠心') {
  return (kind, lang) => {
    const prefix = kind === 'done' ? 'pageDone' : kind === 'failed' ? 'pageFailed' : kind === 'denied' ? 'pageDenied' : 'pageStale';
    const values = { product: productName, shortProduct: shortProductName };
    const heading = t(lang, /** @type {MessageKey} */ (`${prefix}Title`), values);
    const brand = t(lang, 'pageBrandName', values);
    return {
      kind,
      brand,
      title: `${heading} · ${lang === 'zh' ? productName : brand}`,
      heading,
      body: t(lang, /** @type {MessageKey} */ (`${prefix}Body`), values),
      ...(kind === 'done' ? { openLabel: t(lang, 'pageDoneOpen', values) } : {}),
    };
  };
}

module.exports = { MESSAGES, pickLang, t, errorText, accountLine, callbackPageText };
