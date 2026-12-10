// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { APPEARANCE_STORAGE_KEY, useAppearance } from '../src/appearance'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  localStorage.clear()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

test('存过旧缺省（v1 里的匠心红）的浏览器回到新缺省的蓝色一次，旧键不再读', () => {
  localStorage.setItem('jx.console.appearance.v1', JSON.stringify({ scheme: 'dark', variant: 'inset', color: '#bd3f2b', collapsed: true }))
  const { result } = renderHook(() => useAppearance())
  expect(APPEARANCE_STORAGE_KEY).toBe('jx.console.appearance.v2')
  expect(result.current.appearance).toMatchObject({ scheme: 'system', background: 'green', layout: 'mixed-nav', tabStyle: 'card', color: '#1664ff', collapsed: false })
  expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}')).toMatchObject({ color: '#1664ff' })
  expect(document.body.style.getPropertyValue('--dsw-alias-button-primary-fill')).toBe('')
})

test('新键里存的选择照常读出来：选了匠心红就套上匠心红，选中边框和淡底跟着走', () => {
  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ scheme: 'light', variant: 'floating', color: '#bd3f2b', collapsed: false }))
  const { result } = renderHook(() => useAppearance())
  expect(result.current.appearance.color).toBe('#bd3f2b')
  expect(document.body.style.getPropertyValue('--dsw-alias-button-primary-fill')).not.toBe('')
  expect(document.body.style.getPropertyValue('--dsw-alias-border-selected')).toBe(document.body.style.getPropertyValue('--dsw-alias-brand-primary'))
  expect(document.body.style.getPropertyValue('--dsw-alias-state-business-tertiary')).toContain('5%')
})
