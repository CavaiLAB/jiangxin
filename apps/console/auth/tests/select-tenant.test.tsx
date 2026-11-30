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

  it('票据失效：重新取一张、重新列出选项，提示选择已过期、请重新选择（不叫人重新登录）', async () => {
    const api = fakeApi({ select: async () => { throw apiError(400, 'LOGIN_TICKET_INVALID') } })
    const { user } = renderAt(SWITCH_URL, api)
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    expect(await screen.findByText('选择已过期，请重新选择。')).toBeTruthy()
    expect(screen.queryByText('登录已失效：停留得太久，或者已经在别处完成。请重新登录。')).toBeNull()
    expect(screen.getByRole('button', { name: '乙方贸易' })).toBeTruthy()
    expect(api.beginSwitch).toHaveBeenCalledTimes(2)
    // 换语言：提示跟着换。
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByText('Your selection has expired. Choose again.')).toBeTruthy()
  })

  it('票据失效后重取失败，点「重试」成功：上一次的提示不再挂着', async () => {
    const api = fakeApi({ select: async () => { throw apiError(400, 'LOGIN_TICKET_INVALID') } })
    const { user } = renderAt(SWITCH_URL, api)
    const first = await screen.findByRole('button', { name: '甲方科技' })
    api.beginSwitch.mockRejectedValueOnce(apiError(503, 'UNAVAILABLE'))
    await user.click(first)
    expect(await screen.findByText('没能读取可以切换的工作空间，当前的工作空间不变。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('button', { name: '甲方科技' })).toBeTruthy()
    expect(api.beginSwitch).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('选择时的错误：重新列选项以后不再挂着', async () => {
    const api = fakeApi({ select: async () => { throw apiError(403, 'TENANT_NOT_ACTIVE') } })
    const { user } = renderAt(SWITCH_URL, api)
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    api.select.mockRejectedValueOnce(apiError(400, 'LOGIN_TICKET_INVALID'))
    await user.click(screen.getByRole('button', { name: '乙方贸易' }))
    expect(await screen.findByText('选择已过期，请重新选择。')).toBeTruthy()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('return_url 不对：入口无效，不调接口', async () => {
    const api = fakeApi()
    renderAt(`/login/select-tenant?return_url=${encodeURIComponent('https://evil.example/connect/authorize?client_id=x')}`, api)
    expect(screen.getByTestId('identity-invalid-entry')).toBeTruthy()
    expect(api.beginSwitch).not.toHaveBeenCalled()
  })
})
