import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { apiError, fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const SWITCH_URL = `/login/select-tenant?return_url=${encodeURIComponent(AUTHORIZE)}`

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})

describe('切换工作空间', () => {
  it('打开先换票据，选了以后回到授权请求', async () => {
    const api = fakeApi()
    const { user } = renderAt(SWITCH_URL, api)
    expect(document.title).toBe('选择工作空间 · 匠心工业智能体平台')
    await user.click(await screen.findByRole('button', { name: '乙方贸易' }))
    expect(api.beginSwitch).toHaveBeenCalledTimes(1)
    expect(api.select).toHaveBeenCalledWith(expect.objectContaining({ membershipId: 'm-beta' }), expect.anything())
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('账号 Cookie 失效（401）：换到登录页，登录完仍回到同一个授权请求', async () => {
    const api = fakeApi({ beginSwitch: async () => { throw apiError(401, 'UNAUTHENTICATED') } })
    renderAt(SWITCH_URL, api)
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`))
    expect(screen.getByText('登录已失效，正在回到登录页…')).toBeTruthy()
  })

  it('换票据失败：说明当前工作空间不变，可以重试或取消', async () => {
    let calls = 0
    const api = fakeApi({ beginSwitch: async () => { calls += 1; throw apiError(503, 'UNAVAILABLE') } })
    const { user } = renderAt(SWITCH_URL, api)
    expect(await screen.findByText('没能读取可以切换的工作空间，当前的工作空间不变。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(calls).toBe(2))
    await user.click(await screen.findByRole('button', { name: '取消，回到应用' }))
    expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE)
  })

  it('取消：回到授权请求，会话不变', async () => {
    const api = fakeApi()
    const { user } = renderAt(SWITCH_URL, api)
    await user.click(await screen.findByRole('button', { name: '取消，回到应用' }))
    expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE)
    expect(api.select).not.toHaveBeenCalled()
  })

  it('票据失效：重新取一张，提示原因', async () => {
    const api = fakeApi({ select: async () => { throw apiError(400, 'LOGIN_TICKET_INVALID') } })
    const { user } = renderAt(SWITCH_URL, api)
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    expect(await screen.findByText('登录已失效：停留得太久，或者已经在别处完成。请重新登录。')).toBeTruthy()
    expect(api.beginSwitch).toHaveBeenCalledTimes(2)
  })

  it('return_url 不对：入口无效，不调接口', async () => {
    const api = fakeApi()
    renderAt(`/login/select-tenant?return_url=${encodeURIComponent('https://evil.example/connect/authorize?client_id=x')}`, api)
    expect(screen.getByTestId('identity-invalid-entry')).toBeTruthy()
    expect(api.beginSwitch).not.toHaveBeenCalled()
  })
})
