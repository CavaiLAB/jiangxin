import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// 每个用例结束卸载渲染的组件，清掉本机存储里记住的语言。
afterEach(() => {
  cleanup()
  window.localStorage.clear()
})
