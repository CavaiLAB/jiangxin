import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const dshPrimitivesEntry = fileURLToPath(new URL('../../packages/platform/src/standalone/dsh-primitives.ts', import.meta.url))

const selfHosted = process.env.RUNNER_ENVIRONMENT === 'self-hosted'
const runnerSetup = selfHosted ? ['tests/runner-setup.ts'] : []

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@deepseek-ai\/dsh-client-ui-primitives$/, replacement: dshPrimitivesEntry }],
    dedupe: ['react', 'react-dom', 'lucide-react'],
  },
  test: {
    // 一次性来宾上会并行跑多个 jsdom 套件，覆盖率阶段也会重放完整的多步交互。
    ...(selfHosted ? { maxWorkers: 2, testTimeout: 15_000 } : {}),
    projects: [
      {
        extends: true,
        test: {
          name: 'admin',
          setupFiles: runnerSetup,
          include: ['admin/tests/**/*.test.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'auth',
          environment: 'jsdom',
          include: ['auth/tests/**/*.test.{ts,tsx}'],
          setupFiles: [...runnerSetup, 'auth/tests/setup.ts'],
          restoreMocks: true,
        },
      },
    ],
  },
})
