import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { runnerLimits } from '../../tools/ci-vitest'

// 浏览器一半的渲染测试（tests/*.test.tsx）。DSH 原语照 @jx/ui-kit 的做法指到独立宿主的轻量出口，
// 避开 lib/index.js 带的重依赖；其余照常解析。
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@deepseek-ai\/dsh-client-ui-primitives$/,
        replacement: fileURLToPath(new URL('../../packages/platform/src/standalone/dsh-primitives.ts', import.meta.url)),
      },
    ],
    dedupe: ['react', 'react-dom'],
  },
  test: {
    ...runnerLimits,
    environment: 'jsdom',
    include: ['tests/**/*.test.tsx'],
    restoreMocks: true,
  },
})
