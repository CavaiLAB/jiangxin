const config = require('../../config')

Page({
  data: {
    stage: 'invalid',
    heading: '请从电脑扫码',
    description: '在匠心登录页选择微信，用微信扫描页面上的小程序码。',
    busy: false,
    needsPhone: false,
    error: ''
  },

  onLoad(query) {
    this.acceptScene(query)
  },

  onShow() {
    if (typeof wx.getEnterOptionsSync !== 'function') return
    const options = wx.getEnterOptionsSync()
    if (options && options.path === 'pages/confirm/index') this.acceptScene(options.query)
  },

  acceptScene(query) {
    if (!config.identityOrigin) {
      this.setData({ stage: 'preview', heading: '确认在电脑上登录匠心', description: '开发者工具本地预览。配置小程序 AppID 和身份服务后即可扫码授权。' })
      return
    }
    let scene = ''
    try { scene = decodeURIComponent((query && query.scene) || '') } catch { return }
    if (!/^[0-9a-f]{32}$/.test(scene) || this.lastScene === scene) return
    this.lastScene = scene
    this.scene = scene
    this.setData({
      stage: 'confirm',
      heading: '确认在电脑上登录匠心',
      description: '请确认这是你正在操作的电脑。已绑定微信可一键确认登录，首次登录需授权手机号关联企业账号。',
      busy: false,
      needsPhone: false,
      error: ''
    })
  },

  quickConfirm() {
    if (this.data.stage !== 'confirm' || this.data.busy || !config.identityOrigin) return
    this.submitConfirm(null)
  },

  authorize(event) {
    if (this.data.stage !== 'confirm' || this.data.busy || !config.identityOrigin) return
    const phoneCode = event.detail && event.detail.code
    if (!phoneCode) {
      this.setData({ error: '未取得手机号授权。你可以取消，返回电脑选择其他登录方式。' })
      return
    }
    this.submitConfirm(phoneCode)
  },

  submitConfirm(phoneCode) {
    const scene = this.scene
    this.setData({ busy: true, error: '' })
    wx.login({
      success: result => {
        if (this.scene !== scene) return
        if (!result.code) return this.retry(scene)
        const payload = phoneCode ? { scene, js_code: result.code, phone_code: phoneCode } : { scene, js_code: result.code }
        wx.request({
          url: config.identityOrigin + '/api/identity/wechat/confirm', method: 'POST', timeout: 25000,
          header: { 'content-type': 'application/json' },
          data: payload,
          success: response => {
            if (this.scene !== scene) return
            if (response.statusCode === 204) {
              this.scene = ''
              this.setData({ stage: 'done', heading: '已确认', description: '请回到发起登录的电脑继续。', busy: false, needsPhone: false })
            } else if (response.statusCode === 200 && response.data && response.data.status === 'phone_required') {
              this.setData({
                busy: false,
                needsPhone: true,
                description: '首次使用微信登录或企业策略要求核验手机号，请点击下方按钮授权手机号并完成登录。',
                error: ''
              })
            } else if (response.data && response.data.code === 'LOGIN_TICKET_INVALID') {
              this.scene = ''
              this.setData({ stage: 'expired', heading: '二维码已失效', description: '请在电脑上刷新二维码并重新扫描。', busy: false, needsPhone: false })
            } else {
              this.retry(scene, response.statusCode === 429 ? '操作过于频繁，请稍后重试。' : '')
            }
          },
          fail: () => this.retry(scene)
        })
      },
      fail: () => this.retry(scene)
    })
  },

  retry(scene, message) {
    if (this.scene === scene) this.setData({ busy: false, error: message || '授权未完成。请重新授权，或回到电脑刷新二维码。' })
  },

  cancel() {
    if (this.data.busy) return
    this.scene = ''
    this.setData({ stage: 'cancelled', heading: '已取消', description: '你可以关闭此页，回到电脑选择其他登录方式。', needsPhone: false, error: '' })
  }
})
