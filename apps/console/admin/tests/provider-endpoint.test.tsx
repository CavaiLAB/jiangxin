// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { ProviderEndpoint, providers, trimTrailingSlashes } from '@jx/compute-inference'

afterEach(cleanup)

test('去掉末尾的斜杠：零个、一个、多个，全是斜杠，空串', () => {
  expect(trimTrailingSlashes('https://api.deepseek.com')).toBe('https://api.deepseek.com')
  expect(trimTrailingSlashes('https://api.deepseek.com/')).toBe('https://api.deepseek.com')
  expect(trimTrailingSlashes('https://models.example.test/v1///')).toBe('https://models.example.test/v1')
  expect(trimTrailingSlashes('https://models.example.test//v1/')).toBe('https://models.example.test//v1')
  expect(trimTrailingSlashes('/')).toBe('')
  expect(trimTrailingSlashes('///')).toBe('')
  expect(trimTrailingSlashes('')).toBe('')
})

test('地址末尾多出的斜杠不影响「供应商默认地址」的判断', () => {
  const preset = providers.find(p => p.id === 'deepseek')!
  const button = () => screen.getByRole('button', { name: '使用供应商默认地址' }) as HTMLButtonElement
  const view = render(<ProviderEndpoint preset={preset} value={preset.url + '//'} change={() => {}} />)
  expect(button().disabled).toBe(true)
  expect(screen.getByText('供应商默认地址')).toBeTruthy()
  view.rerender(<ProviderEndpoint preset={preset} value={preset.url + '/v1/'} change={() => {}} />)
  expect(button().disabled).toBe(false)
  expect(screen.getByText('自定义地址')).toBeTruthy()
})
