'use strict';

/**
 * 应用菜单里「账号」那一栏的内容。只算出要显示哪些项，不依赖 Electron，方便测试。
 * 和 DSH 侧栏底部的账号行（plugins/desktop-account）是同一套：两处的动作走主进程的同一段代码。
 *
 *   没配置平台地址   一行置灰的说明
 *   没登录           登录…（连不上平台、上次登录已失效时上面多一行置灰的说明）
 *   正在登录         一行置灰的说明、取消登录
 *   已登录           名字、工作空间（都置灰，只是显示）、退出登录。要换工作空间就退出后重新登录时选。
 */

const { t } = require('./messages');

/**
 * @param {object} input
 * @param {import('./session').AccountView} input.view
 * @param {import('./messages').Lang} input.lang
 * @param {() => void} input.signIn
 * @param {() => void} input.cancelSignIn
 * @param {() => void} input.signOut
 * @returns {Array<{ label?: string, type?: 'separator', enabled?: boolean, click?: () => void }>}
 */
function accountMenuTemplate({ view, lang, signIn, cancelSignIn, signOut }) {
  if (!view.configured) return [{ label: t(lang, 'menuNotConfigured'), enabled: false }];
  if (view.status === 'signingIn') {
    return [
      { label: t(lang, 'menuSigningIn'), enabled: false },
      { label: t(lang, 'menuCancelSignIn'), click: cancelSignIn },
    ];
  }
  if (view.status === 'signedIn') {
    return [
      { label: view.name ?? t(lang, 'menuSignedIn'), enabled: false },
      ...(view.workspace === null ? [] : [{ label: t(lang, 'menuWorkspace', { workspace: view.workspace }), enabled: false }]),
      ...(view.persisted ? [] : [{ label: t(lang, 'menuNotPersisted'), enabled: false }]),
      { type: /** @type {'separator'} */ ('separator') },
      { label: t(lang, 'menuSignOut'), click: signOut },
    ];
  }
  const note = view.reason === 'offline' ? 'gateOffline' : view.reason === 'expired' ? 'gateExpired' : undefined;
  return [
    ...(note === undefined ? [] : [{ label: t(lang, note), enabled: false }]),
    { label: t(lang, 'menuSignIn'), click: signIn },
  ];
}

module.exports = { accountMenuTemplate };
