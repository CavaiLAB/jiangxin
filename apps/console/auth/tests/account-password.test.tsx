import { screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { accountHint, accountPasswordPath } from '../../shared/account-password'
import { IdentityApiError } from '../src/lib/api'
import { fakeApi } from './fake-identity'
import { renderAt } from './render'

const entry = accountPasswordPath + '#subject=operator&client_id=console&membership_id=m1'

it('改密页不接收回跳、令牌、重复或空白标识，使用后清理公开片段', () => {
  for (const extra of ['&token=no', '&returnTo=https://bad.example/', '&subject=other', '&x=1']) {
    expect(accountHint(entry.slice(entry.indexOf('#')) + extra)).toBeNull()
  }
  expect(accountHint('#subject=+&client_id=console')).toBeNull()
  expect(accountHint('#subject=operator&client_id=console')).toEqual({ subject: 'operator', clientId: 'console', membershipId: null })
  renderAt(accountPasswordPath + '?returnTo=unsafe#subject=operator&client_id=console', fakeApi())
  expect(screen.queryByLabelText('当前密码')).toBeNull()
})

it('已校验表单才调用改密，对主体变更和策略错误分别提示，成功后移除全部表单', async () => {
  const change = vi.fn().mockRejectedValueOnce(new IdentityApiError(409, 'ACCOUNT_CHANGED'))
    .mockRejectedValueOnce(new IdentityApiError(400, 'PASSWORD_POLICY_VIOLATION')).mockResolvedValueOnce(undefined)
  const { user } = renderAt(entry, fakeApi({ changeOwnPassword: change }))
  expect(location.hash).toBe('')
  const input = async (name: string, value: string) => {
    const node = screen.getByLabelText(name)
    await user.clear(node)
    await user.type(node, value)
  }
  const submit = () => user.click(screen.getByRole('button', { name: '确认修改' }))
  await input('登录账号', 'operator')
  await input('当前密码', 'old-local')
  await input('新密码', 'old-local')
  await input('确认新密码', 'wrong')
  await submit()
  expect(screen.getByRole('alert').textContent).toContain('不一致')
  await input('确认新密码', 'old-local')
  await submit()
  expect(screen.getByRole('alert').textContent).toContain('不能与当前密码相同')
  expect(change).not.toHaveBeenCalled()
  await input('新密码', 'new-local')
  await input('确认新密码', 'new-local')
  for (const message of ['当前账号与管理端身份不一致', '密码策略']) {
    await submit()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(message))
  }
  await submit()
  expect(await screen.findByRole('heading', { name: '密码已修改' })).toBeTruthy()
  expect(screen.queryByLabelText('新密码')).toBeNull()
  expect(change).toHaveBeenLastCalledWith({ subject: 'operator', clientId: 'console', membershipId: 'm1',
    identifier: 'operator', current: 'old-local', next: 'new-local' }, expect.any(AbortSignal))
})
