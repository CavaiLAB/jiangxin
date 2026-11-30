import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { apiError, fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const setup = '/login/setup?ReturnUrl=' + encodeURIComponent(AUTHORIZE)

describe('超级管理员首次设置', () => {
  it('本机只需用户名和密码，完成后回到原授权请求的账号登录页', async () => {
    const navigation = spyNavigation()
    const api = fakeApi({ firstRun: async () => 'local' })
    const { user } = renderAt(setup, api)
    await user.type(await screen.findByLabelText('用户名'), 'newadmin')
    await user.type(screen.getByLabelText('创建密码'), 'My-First-Password')
    await user.type(screen.getByLabelText('确认密码'), 'different')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
    expect(api.createFirstOperator).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('确认密码'))
    await user.type(screen.getByLabelText('确认密码'), 'My-First-Password')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
    expect(api.createFirstOperator).toHaveBeenCalledWith({ username: 'newadmin', password: 'My-First-Password' }, expect.any(AbortSignal))
    expect(await screen.findByRole('heading', { name: '初始化已完成' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '前往账号登录' }))
    expect(navigation.replace).toHaveBeenCalledWith('/login?ReturnUrl=' + encodeURIComponent(AUTHORIZE))
  })

  it('远程安装需填部署密钥，若已被另一窗口初始化则退出创建流程', async () => {
    const api = fakeApi({ firstRun: async () => 'key', createFirstOperator: async () => { throw apiError(409, 'CONFLICT') } })
    const { user } = renderAt(setup, api)
    await user.type(await screen.findByLabelText('用户名'), 'newadmin')
    await user.type(screen.getByLabelText('创建密码'), 'ExamplePassword')
    await user.type(screen.getByLabelText('确认密码'), 'ExamplePassword')
    await user.type(screen.getByLabelText('安装密钥'), 'local-installation-proof')
    await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
    expect(await screen.findByRole('heading', { name: '初始化已完成' })).toBeTruthy()
    expect(screen.queryByLabelText('安装密钥')).toBeNull()
  })

  it('已初始化的安装直接返回正常登录', async () => {
    const navigation = spyNavigation()
    renderAt(setup, fakeApi())
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/login?ReturnUrl=' + encodeURIComponent(AUTHORIZE)))
    expect(screen.queryByRole('button', { name: '创建超级管理员' })).toBeNull()
  })
})
