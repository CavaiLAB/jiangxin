import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { runnerLimits, selfHosted } from '../../tools/ci-vitest'

const dshPrimitivesEntry = fileURLToPath(new URL('../../packages/platform/src/standalone/dsh-primitives.ts', import.meta.url))

const runnerSetup = selfHosted ? ['tests/runner-setup.ts'] : []

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@deepseek-ai\/dsh-client-ui-primitives$/, replacement: dshPrimitivesEntry }],
    dedupe: ['react', 'react-dom', 'lucide-react'],
  },
  test: {
    ...runnerLimits,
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
