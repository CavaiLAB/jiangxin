import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'
import { connectionForms } from './connection-forms.mjs'

const verify = (value, message) => {
  if (!value) throw Object.assign(new Error(message), { safeDiagnostic: true })
}
const success = (response, action) => {
  verify(response.ok(), action + ' HTTP ' + response.status())
  return response
}
const command = (page, label) => page.getByRole('button', { name: label, exact: true })
const named = (page, label) => command(page, label + ' · 工单服务')
const accountPath = '/login/account/connections'
const prompt = 'MOCK_CALL mcp__work-orders__whoami {}'

export async function checkHosted(fixture, estate) {
  const identity = new URL(fixture.identity).origin,
    gateway = new URL(fixture.gatewayTls).origin,
    oauth = new URL(fixture.oauth).origin
  const member = {
    username: 'u' + randomBytes(8).toString('hex'),
    displayName: '托管验收成员',
    initialPassword: 'Jx7-' + randomBytes(16).toString('hex'),
    password: 'Jx7-' + randomBytes(16).toString('hex')
  }
  const { login, addMember, connect, form } = connectionForms({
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
  })
  const browser = await chromium.launch({
    env: { PATH: process.env.PATH, HOME: estate.browserHome, TMPDIR: process.env.TMPDIR, LANG: 'C.UTF-8' }
  })
  let step = '建立三个独立浏览器上下文'
  const sessions = []
  const details = new Set()
  try {
    const origins = new Set([identity, gateway, oauth, estate.origin])
    const contexts = await Promise.all([1, 2, 3].map(() => browser.newContext({ locale: 'zh-CN', serviceWorkers: 'block' })))
    for (const ctx of contexts) {
      await ctx.route('**/*', (route) =>
        origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
      )
      ctx.on('response', (response) => {
        const url = new URL(response.url())
        if (response.status() >= 400 && origins.has(url.origin))
          details.add(url.origin === estate.origin ? '门户HTTP' + response.status() : '平台HTTP' + response.status())
      })
    }
    const [first, peer, other] = contexts
    const account = { username: fixture.username, password: fixture.password }
    const admin = await first.newPage(),
      bAdmin = await other.newPage()
    const pages = await Promise.all(contexts.map((context) => context.newPage()))
    step = '两个租户、三个成员身份'
    await login(first, account)
    await admin.goto(gateway + '/admin/?section=connectors')
    await expect(named(admin, '启用')).toBeVisible({ timeout: 20000 })
    await addMember(first)
    await login(peer, member)
    await login(other, account, fixture.otherTenantId)
    await bAdmin.goto(gateway + '/admin/?section=connectors')
    await expect(named(bAdmin, '启用')).toBeVisible()
    const actors = await Promise.all(
      contexts.map(async (ctx) => (await success(await ctx.request.get(identity + '/api/identity/me'), '读本人')).json())
    )
    verify(
      actors[0].tenant_id === actors[1].tenant_id &&
        actors[0].tenant_id !== actors[2].tenant_id &&
        actors[0].person_id === actors[2].person_id &&
        actors[0].person_id !== actors[1].person_id &&
        new Set(actors.map((a) => a.membership_id)).size === 3,
      '假成员分配不符'
    )
    step = '启动三台私网 DSH 和正式双端口门户'
    await estate.startPortal(actors, gateway)
    const portals = await Promise.all(contexts.map((c) => c.newPage()))
    for (const [i, ctx] of contexts.entries()) {
      const page = portals[i]
      await page.goto(estate.origin + '/')
      if (new URL(page.url()).origin === identity) {
        const where = new URL(page.url()),
          flow = where.searchParams.get('flow')
        verify(where.pathname === '/login/consent' && flow, '门户没有进入预登记客户端的同意页')
        await success(await ctx.request.get(identity + '/connect/consent?flow=' + encodeURIComponent(flow)), '读门户同意页')
        const approved = await (await form(ctx, '/connect/consent', { flow, decision: 'allow' })).json()
        const resume = new URL(approved.return_url ?? where.searchParams.get('return_url'), identity)
        verify(resume.origin === identity && resume.pathname === '/connect/authorize', '门户同意返回路径不符')
        await page.goto(resume.href)
      }
      await page.waitForURL((url) => url.origin === estate.origin && url.pathname === '/')
    }
    console.log('已通过三个独立浏览器的身份服务登录、门户回调和托管实例分配。')
    const sessionCookies = await Promise.all(
      contexts.map(async (ctx) => (await ctx.cookies(estate.origin)).find((c) => c.name === 'qian.sid')?.value)
    )
    await estate.collectSessions(actors, sessionCookies, gateway)
    async function rpc(i, method, payload) {
      const result = await contexts[i].request.post(estate.origin + '/api/' + method, {
        headers: { Origin: estate.origin },
        data: { type: 'client-request', rpcId: randomUUID(), method, payload: { args: payload } },
        maxRedirects: 0
      })
      success(result, '门户 RPC ' + method)
      const envelope = await result.json()
      verify(envelope.result?.ok === true, '实例 RPC ' + method + ' 失败')
      return envelope.result.value
    }
    async function chat(i, expected, subject) {
      const before = await estate.subjects(),
        modelBefore = await estate.modelCount()
      const witness = estate.probe + '-' + i + '-conversation'
      const { sessionId } = await rpc(i, 'session/create', { request: { cwd: '/state/workspace' } })
      sessions.push([i, sessionId])
      const catalog = await rpc(i, 'session/modelCatalog', {})
      const group = catalog.groups.find((g) => g.models.some((m) => m.id === 'jx-mock-chat'))
      verify(group, '成员没有获开放的假模型')
      await rpc(i, 'session/selectModel', { request: { sessionId, provider: group.id, model: 'jx-mock-chat' } })
      await rpc(i, 'session/prompt', {
        request: {
          requestId: randomUUID(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: witness + '\n' + prompt }]
        }
      })
      for (let tries = 0; tries < 125; tries++) {
        const page = await rpc(i, 'session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 30 } })
        const data = Buffer.from(JSON.stringify(page))
        await estate.scan(data)
        const content = data.toString()
        if (
          content.includes(expected) &&
          content.includes('工具调用已完成') &&
          content.includes(witness) &&
          page.records?.some((r) => r.event?.type === 'turn/end' && r.event?.data?.reason?.kind !== 'error')
        ) {
          await estate.verifyRound(modelBefore, expected)
          const added = (await estate.subjects()).slice(before.length)
          verify(subject ? added.length === 1 && added[0] === subject : added.length === 0, '上游调用数或成员不符')
          return
        }
        if (page.records?.some((r) => r.event?.type === 'turn/end')) throw new Error('对话回复没有期望的结果')
        await delay(420)
      }
      throw new Error('托管对话没有结束')
    }
    step = '关闭的连接器与被拒的授权'
    await chat(0, 'CONNECTION_NOT_ENABLED')
    step = '甲工作空间管理员从页面启用连接器'
    await named(admin, '启用').click()
    await expect(named(admin, '停用')).toBeVisible()
    step = '成员在账号页开始、在假授权页拒绝'
    await pages[0].goto(identity + accountPath)
    await connect(pages[0], 'alice', false)
    await chat(0, 'CONNECTION_REQUIRED')
    step = '成员连接、专库冷读、命中缓存与模型工具结果'
    await connect(pages[0], 'alice', true)
    verify((await estate.audit(actors[0])) === '1|0|0|0', '初次代发前专库有读取')
    await chat(0, '服务端认出的调用方：alice', 'alice')
    verify((await estate.audit(actors[0])) === '1|1|1|1', '第一次代发专库读取归属有误')
    await chat(0, '服务端认出的调用方：alice', 'alice')
    verify((await estate.audit(actors[0])) === '1|1|1|1', '热缓存增加了专库读取')
    step = '同租户的另一成员和另一个租户'
    await chat(1, 'CONNECTION_REQUIRED')
    await chat(2, 'CONNECTION_NOT_ENABLED')
    await pages[1].goto(identity + accountPath)
    await connect(pages[1], 'bob', true)
    await named(bAdmin, '启用').click()
    await expect(named(bAdmin, '停用')).toBeVisible()
    await pages[2].goto(identity + accountPath)
    await connect(pages[2], 'carol', true)
    await chat(1, '服务端认出的调用方：bob', 'bob')
    await chat(2, '服务端认出的调用方：carol', 'carol')
    step = '第三方暂时无法刷新、恢复以及主动撤销'
    await estate.failRefresh('alice')
    await chat(0, '连接器暂时无法接通')
    verify(estate.refreshFailures() > 0, '没有承接真实刷新失败')
    await estate.retryReady(actors[0])
    await chat(0, '服务端认出的调用方：alice', 'alice')
    await estate.revokeAtIssuer('alice')
    await chat(0, 'CONNECTION_REAUTH_REQUIRED')
    await chat(1, '服务端认出的调用方：bob', 'bob')
    await chat(2, '服务端认出的调用方：carol', 'carol')
    step = '成员断开与租户停用的隔离'
    await pages[1].goto(identity + accountPath)
    await named(pages[1], '断开').click()
    await command(pages[1], '确认断开').click()
    await expect(named(pages[1], '连接')).toBeVisible()
    await chat(1, 'CONNECTION_REQUIRED')
    await named(admin, '停用').click()
    await command(admin, '确认停用').click()
    await expect(named(admin, '启用')).toBeVisible()
    await chat(0, 'CONNECTION_NOT_ENABLED')
    await chat(2, '服务端认出的调用方：carol', 'carol')
    step = '实例文件、进程环境、日志和全部对话逐字扫描'
    await estate.collectSessions(actors, sessionCookies, gateway)
    await estate.verifyInstances()
    for (const [i, sessionId] of sessions)
      await estate.scan(
        Buffer.from(
          JSON.stringify(
            await rpc(i, 'session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 50 } })
          )
        )
      )
    console.log(
      '通过：三台真实托管实例、两个租户和三个成员身份的工具对话，关闭、拒绝、刷新失败、对方吊销、本人断开、专库冷读与缓存、四类凭据扫描。'
    )
  } catch (error) {
    const reason = error.safeDiagnostic
      ? error.message
      : ['TimeoutError', 'TypeError', 'SyntaxError'].includes(error.name)
        ? error.name
        : '检查未通过'
    const sites = [...String(error.stack ?? '').matchAll(/\/(hosted-connections|connection-forms|fixture)\.mjs:(\d+):\d+/g)]
      .slice(0, 4)
      .map((m) => m[1] + '.mjs:' + m[2])
    console.error('托管联调失败于「' + step + '」：' + reason + '，' + [...details, ...sites].join('、'))
    throw new Error('托管验收失败')
  } finally {
    await browser.close()
  }
}
