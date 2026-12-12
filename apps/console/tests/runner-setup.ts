import { configure } from '@testing-library/dom'

// 异步查询在目标出现时立即返回。覆盖率插桩下首次渲染有时会超过默认的一秒。
configure({ asyncUtilTimeout: 4_000 })
