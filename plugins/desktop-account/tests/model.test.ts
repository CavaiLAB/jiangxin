/**
 * 账号行的纯逻辑：认账号接口与账号信息、头像上的字、账号行与菜单的样子、方向键挪焦点。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { avatarChar, desktopAccount, menuEntries, moveFocus, readView, rowModel, type AccountView } from '../src/client/model.ts'

const noop = (): Promise<unknown> => Promise.resolve(undefined)
const fullApi = { get: noop, subscribe: () => () => {}, signIn: noop, switchWorkspace: noop, openAdmin: noop, signOut: noop }

test('只有客户端给了完整的账号接口才认；Web 端没有就是 null', () => {
  assert.equal(desktopAccount({ jiangxinDesktop: { account: fullApi } }), fullApi)
  assert.equal(desktopAccount({}), null)
  assert.equal(desktopAccount(undefined), null)
  assert.equal(desktopAccount(null), null)
  assert.equal(desktopAccount({ jiangxinDesktop: { shell: 'thin' } }), null)
  assert.equal(desktopAccount({ jiangxinDesktop: { account: 'x' } }), null)
  const { signOut: _dropped, ...partial } = fullApi
  assert.equal(desktopAccount({ jiangxinDesktop: { account: partial } }), null)
})

test('账号信息：格式对才认，名字和工作空间去掉首尾空白，admin 只认 true', () => {
  assert.deepEqual(readView({ status: 'signedIn', name: ' 林晓舟 ', workspace: '华辰精工', admin: true }), {
    status: 'signedIn', name: '林晓舟', workspace: '华辰精工', admin: true,
  })
  assert.deepEqual(readView({ status: 'signedOut', name: '', workspace: 3, admin: 'yes' }), {
    status: 'signedOut', name: null, workspace: null, admin: false,
  })
  assert.equal(readView({ status: 'loggedIn' }), null)
  assert.equal(readView({ name: 'x' }), null)
  assert.equal(readView(null), null)
  assert.equal(readView('signedIn'), null)
})

test('头像上的字：中文名取「名」的第一个字，别的取第一个字并大写', () => {
  assert.equal(avatarChar('林晓舟'), '晓')
  assert.equal(avatarChar('张三'), '三')
  assert.equal(avatarChar('欧阳晓舟'), '晓')
  assert.equal(avatarChar('演示管理员'), '演')
  assert.equal(avatarChar('lin xiaozhou'), 'L')
  assert.equal(avatarChar('Ops 团队'), 'O')
  assert.equal(avatarChar('  '), '')
  assert.equal(avatarChar(null), '')
  // 用码点切：扩展区的汉字不会被劈成两半。
  assert.equal(avatarChar('𠀀𠀁'), '𠀁')
})

const signedIn: AccountView = { status: 'signedIn', name: '林晓舟', workspace: '华辰精工', admin: true }

test('账号行：没配平台地址或没拿到信息不显示；没登录是「未登录」；已登录是名字和工作空间', () => {
  assert.deepEqual(rowModel(null), { kind: 'hidden' })
  assert.deepEqual(rowModel({ ...signedIn, status: 'unconfigured' }), { kind: 'hidden' })
  assert.deepEqual(rowModel({ ...signedIn, status: 'signedOut' }), { kind: 'signedOut', busy: false })
  assert.deepEqual(rowModel({ ...signedIn, status: 'signingIn' }), { kind: 'signedOut', busy: true })
  assert.deepEqual(rowModel(signedIn), { kind: 'signedIn', name: '林晓舟', avatar: '晓', subtitle: '华辰精工' })
  assert.deepEqual(rowModel({ ...signedIn, name: null, workspace: null }), { kind: 'signedIn', name: null, avatar: '', subtitle: null })
})

test('菜单：切换工作空间、打开管理端（有地址才有）、分隔、退出登录；没登录时没有菜单', () => {
  assert.deepEqual(menuEntries(signedIn), [
    { type: 'item', id: 'switchWorkspace' },
    { type: 'item', id: 'openAdmin' },
    { type: 'separator' },
    { type: 'item', id: 'signOut' },
  ])
  assert.deepEqual(menuEntries({ ...signedIn, admin: false }), [
    { type: 'item', id: 'switchWorkspace' },
    { type: 'separator' },
    { type: 'item', id: 'signOut' },
  ])
  assert.deepEqual(menuEntries({ ...signedIn, status: 'signedOut' }), [])
})

test('方向键挪焦点：上下绕回，Home、End 到两头，别的键不管', () => {
  assert.equal(moveFocus(-1, 3, 'ArrowDown'), 0)
  assert.equal(moveFocus(2, 3, 'ArrowDown'), 0)
  assert.equal(moveFocus(-1, 3, 'ArrowUp'), 2)
  assert.equal(moveFocus(0, 3, 'ArrowUp'), 2)
  assert.equal(moveFocus(1, 3, 'Home'), 0)
  assert.equal(moveFocus(1, 3, 'End'), 2)
  assert.equal(moveFocus(1, 3, 'Enter'), null)
  assert.equal(moveFocus(0, 0, 'ArrowDown'), null)
})
