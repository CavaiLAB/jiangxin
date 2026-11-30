import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ConnectorFlow } from '../src/lib/api.ts'
import { ConnectorPage } from '../src/pages/connector-page.tsx'
import { apiError, fakeApi, flow } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const URL_WITH_FLOW = '/login/connector/dex?flow=f-1'

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})

/** 按顺序回放流程状态，最后一个一直重复。 */
function flows(...states: (ConnectorFlow | null)[]) {
  return async () => (states.length > 1 ? states.shift()! : states[0]!)
}

const page = (pollInterval = 10) => <ConnectorPage connectorId="dex" pollInterval={pollInterval} />

describe('单点登录落点：next 的五种值', () => {
  it('done：回到校验过的授权请求', async () => {
    const api = fakeApi({ readFlow: flows(flow({ next: 'done', binding: null, returnUrl: AUTHORIZE })) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(api.readFlow).toHaveBeenCalledWith('f-1', expect.anything())
  })

  it('done 但回去的地址不对：出错，不跳', async () => {
    const api = fakeApi({ readFlow: flows(flow({ next: 'done', binding: null, returnUrl: 'https://evil.example/connect/authorize?client_id=x' })) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    expect(await screen.findByTestId('identity-connector-error')).toBeTruthy()
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('wait：隔一会儿再读，直到有结果', async () => {
    const api = fakeApi({ readFlow: flows(flow({ next: 'wait', binding: null }), flow({ next: 'wait', binding: null }), flow({ next: 'done', binding: null, returnUrl: AUTHORIZE })) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(api.readFlow).toHaveBeenCalledTimes(3)
  })

  it('error：带上流程里的错误原因', async () => {
    const api = fakeApi({ readFlow: flows(flow({ next: 'error', binding: null, errorCode: 'AUTH_CONNECTOR_DENIED' })) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    expect((await screen.findByTestId('identity-connector-error')).textContent).toContain('身份源拒绝或取消了这次登录。')
  })

  it('restart：请人回到应用重新登录', async () => {
    const api = fakeApi({ readFlow: flows(flow({ next: 'restart', binding: null })) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    expect((await screen.findByTestId('identity-connector-error')).textContent).toContain('这次单点登录已经失效。请回到应用重新登录。')
  })

  it('bind：先验证身份，再绑定到已验证账号，绑定后再读一次流程拿去处', async () => {
    const verified = flow({ binding: { external: { displayName: null, email: 'alice@dex.local', username: 'alice' }, allowJit: false, verified: true, account: { displayName: '演示用户' } } })
    const api = fakeApi({
      readFlow: flows(flow(), flow({ next: 'done', binding: null, returnUrl: AUTHORIZE })),
      flowSignIn: async () => verified,
      flowBind: async () => 'authenticated' as const,
    })
    const { user } = renderAt(URL_WITH_FLOW, api, { node: page() })
    const bind = await screen.findByTestId('identity-connector-bind')
    expect(bind.textContent).toContain('企业身份 alice@dex.local 尚未绑定账号')
    await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'demo')
    await user.type(screen.getByLabelText('密码'), 'pw-1')
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect(api.flowSignIn).toHaveBeenCalledWith({ flow: 'f-1', identifier: 'demo', password: 'pw-1' })
    await user.click(await screen.findByRole('button', { name: '绑定到已验证账号：演示用户' }))
    expect(api.flowBind).toHaveBeenCalledWith({ flow: 'f-1', mode: 'link' })
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('bind：验证时口令不对，就近提示并清掉口令', async () => {
    const api = fakeApi({ readFlow: flows(flow()), flowSignIn: async () => { throw apiError(401, 'INVALID_CREDENTIALS') } })
    const { user } = renderAt(URL_WITH_FLOW, api, { node: page() })
    await user.type(await screen.findByLabelText('用户名、手机号或邮箱'), 'demo')
    await user.type(screen.getByLabelText('密码'), 'wrong')
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect(await screen.findByText('账号或密码不正确。')).toBeTruthy()
    expect((screen.getByLabelText('密码') as HTMLInputElement).value).toBe('')
  })

  it('bind：租户允许时可以创建新账号；放弃以后说明怎么重来', async () => {
    const api = fakeApi({ readFlow: flows(flow({ binding: { external: { displayName: 'Alice', email: null, username: null }, allowJit: true, verified: false, account: null } })), flowBind: async () => 'cancelled' as const })
    const { user } = renderAt(URL_WITH_FLOW, api, { node: page() })
    expect(await screen.findByRole('button', { name: '创建新账号并绑定' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '放弃这次登录' }))
    expect(api.flowBind).toHaveBeenCalledWith({ flow: 'f-1', mode: 'cancel' })
    expect(await screen.findByTestId('identity-connector-cancelled')).toBeTruthy()
  })

  it('绑定冲突：留在绑定上说明', async () => {
    const verified = flow({ binding: { external: { displayName: null, email: 'alice@dex.local', username: null }, allowJit: false, verified: true, account: { displayName: '演示用户' } } })
    const api = fakeApi({ readFlow: flows(verified), flowBind: async () => { throw apiError(409, 'AUTH_BINDING_CONFLICT') } })
    const { user } = renderAt(URL_WITH_FLOW, api, { node: page() })
    await user.click(await screen.findByRole('button', { name: '绑定到已验证账号：演示用户' }))
    expect(await screen.findByText('这个企业身份已经关联到这家企业的其他账号。')).toBeTruthy()
  })
})

describe('单点登录落点：读不到或对不上', () => {
  it('没有 flow 参数', async () => {
    const api = fakeApi()
    renderAt('/login/connector/dex', api, { node: page() })
    expect(screen.getByTestId('identity-connector-error')).toBeTruthy()
    expect(api.readFlow).not.toHaveBeenCalled()
  })

  it('流程不存在（不是发起它的浏览器）', async () => {
    const api = fakeApi({ readFlow: flows(null) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    expect(await screen.findByTestId('identity-connector-error')).toBeTruthy()
  })

  it('流程属于别的连接器', async () => {
    const api = fakeApi({ readFlow: flows(flow({ connector: { id: 'other', displayName: null }, next: 'done', binding: null, returnUrl: AUTHORIZE })) })
    renderAt(URL_WITH_FLOW, api, { node: page() })
    expect(await screen.findByTestId('identity-connector-error')).toBeTruthy()
    expect(nav.assign).not.toHaveBeenCalled()
  })
})
