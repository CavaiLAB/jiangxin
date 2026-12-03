// 共用正式账号表单、管理端添加成员和假第三方同意页。每名成员由独立浏览器上下文持有 Cookie。
import { randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'

export function connectionForms({
  identity,
  gateway,
  oauth,
  fixture,
  member,
  named,
  command,
  accountPath,
  success,
  verify
}) {
  async function form(context, path, body) {
    const csrf = await (
      await success(await context.request.get(identity + '/api/identity/csrf', { maxRedirects: 0 }), '取身份服务防伪头')
    ).json()
    return success(
      await context.request.post(identity + path, { headers: { [csrf.header]: csrf.token }, data: body, maxRedirects: 0 }),
      '提交账号表单'
    )
  }
  async function login(context, person, tenantId = fixture.tenantId) {
    let result = await (
      await form(context, '/api/identity/login', {
        client_id: fixture.clientId,
        identifier: person.username,
        password: person.initialPassword ?? person.password,
        tenant_id: tenantId
      })
    ).json()
    if (result.status === 'password_change_required')
      result = await (
        await form(context, '/api/identity/login/password', { ticket: result.ticket, new_password: person.password })
      ).json()
    if (result.status === 'selection_required') {
      const choice = result.choices.find((item) => item.tenant_id === tenantId)
      verify(choice, '没有测试工作空间')
      result = await (
        await form(context, '/api/identity/login/select', { ticket: result.ticket, membership_id: choice.membership_id })
      ).json()
    }
    verify(result.status === 'authenticated' && result.tenant_id === tenantId, '未建立本机指定工作空间的账号会话')
  }
  async function addMember(context) {
    const csrf = await (
      await success(await context.request.get(gateway + '/auth/csrf', { maxRedirects: 0 }), '取网关防伪头')
    ).json()
    const idempotencyKey = randomUUID()
    await success(
      await context.request.post(gateway + '/api/capabilities/qian.identity.server/directory.member.add/invoke', {
        headers: { [csrf.headerName]: csrf.token, 'Idempotency-Key': idempotencyKey },
        data: {
          idempotencyKey,
          identifier: member.username,
          displayName: member.displayName,
          initialPassword: member.initialPassword
        },
        maxRedirects: 0
      }),
      '建立第二位假成员'
    )
  }
  async function connect(page, subject, allow) {
    await named(page, '连接').click()
    await page.waitForURL((url) => url.origin === oauth && url.pathname === '/authorize')
    await page.locator('input[type="radio"][value="' + subject + '"]').check()
    await command(page, allow ? '允许' : '拒绝').click()
    await page.waitForURL((url) => url.origin === identity && url.pathname === accountPath)
    await expect(page.getByText(allow ? '连接成功。' : /对方拒绝或取消了授权/)).toBeVisible()
  }
  return { form, login, addMember, connect }
}
