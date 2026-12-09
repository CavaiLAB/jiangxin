const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/confirm/index.js'), 'utf8')
const scene = 'a'.repeat(32)
function page(identityOrigin = 'https://identity.example.test') {
  const requests = []
  let controller
  vm.runInNewContext(source, {
    require: () => ({ identityOrigin }),
    Page: value => { controller = value },
    wx: {
      login({ success }) { success({ code: 'sample-login-code' }) },
      request(options) { requests.push(options) }
    }
  })
  controller.setData = changes => Object.assign(controller.data, changes)
  return { controller, requests }
}

test('扫码只打开确认页，只有本人授权的两枚凭据才发往构建时设定的身份服务', () => {
  const { controller, requests } = page()
  controller.onLoad({ scene, origin: 'https://another.example.test' })
  assert.equal(controller.data.stage, 'confirm')
  controller.authorize({ detail: {} })
  assert.equal(requests.length, 0)
  controller.authorize({ detail: { code: 'sample-phone-code' } })
  controller.authorize({ detail: { code: 'duplicate' } })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'https://identity.example.test/api/identity/wechat/confirm')
  assert.deepEqual({ ...requests[0].data }, { scene, js_code: 'sample-login-code', phone_code: 'sample-phone-code' })
  requests[0].success({ statusCode: 204 })
  assert.equal(controller.data.stage, 'done')
  assert.equal(controller.scene, '')
})

test('过期、取消及无效场景都不能继续提交', () => {
  const { controller, requests } = page()
  controller.onLoad({ scene: '%' })
  controller.authorize({ detail: { code: 'ignored' } })
  assert.equal(requests.length, 0)
  controller.onLoad({ scene })
  controller.cancel()
  controller.authorize({ detail: { code: 'ignored' } })
  assert.equal(requests.length, 0)
  controller.onLoad({ scene: 'b'.repeat(32) })
  controller.authorize({ detail: { code: 'sample-phone-code' } })
  requests[0].success({ statusCode: 401, data: { code: 'LOGIN_TICKET_INVALID' } })
  assert.equal(controller.data.stage, 'expired')
})

test('同一小程序中重新扫码时旧请求不能确认新场景，游客预览不发起认证', () => {
  const { controller, requests } = page()
  controller.onLoad({ scene })
  controller.authorize({ detail: { code: 'sample-phone-code' } })
  controller.acceptScene({ scene: 'b'.repeat(32) })
  requests[0].success({ statusCode: 204 })
  assert.equal(controller.data.stage, 'confirm')
  const preview = page(null)
  preview.controller.onLoad({ scene })
  assert.equal(preview.controller.data.stage, 'preview')
  preview.controller.authorize({ detail: { code: 'ignored' } })
  assert.equal(preview.requests.length, 0)
})

test('已绑定微信支持一键快速确认；未绑定微信收到 phone_required 后平滑引导授权手机号完成绑定', () => {
  const { controller, requests } = page()
  controller.onLoad({ scene })
  assert.equal(controller.data.needsPhone, false)
  controller.quickConfirm()
  assert.equal(requests.length, 1)
  assert.deepEqual({ ...requests[0].data }, { scene, js_code: 'sample-login-code' })

  // 首次未绑定：服务端返回 200 phone_required，场景不失效并引导手机号授权
  requests[0].success({ statusCode: 200, data: { status: 'phone_required' } })
  assert.equal(controller.data.stage, 'confirm')
  assert.equal(controller.data.needsPhone, true)
  assert.equal(controller.scene, scene)

  // 随后提交手机号授权完成绑定
  controller.authorize({ detail: { code: 'sample-phone-code' } })
  assert.equal(requests.length, 2)
  assert.deepEqual({ ...requests[1].data }, { scene, js_code: 'sample-login-code', phone_code: 'sample-phone-code' })
  requests[1].success({ statusCode: 204 })
  assert.equal(controller.data.stage, 'done')

  // 已绑定微信再次扫码直接一键确认成功
  const nextScene = 'c'.repeat(32)
  controller.onLoad({ scene: nextScene })
  controller.quickConfirm()
  assert.equal(requests.length, 3)
  assert.deepEqual({ ...requests[2].data }, { scene: nextScene, js_code: 'sample-login-code' })
  requests[2].success({ statusCode: 204 })
  assert.equal(controller.data.stage, 'done')
})
