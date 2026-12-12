import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { runnerLimits } from '../../tools/ci-vitest'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@deepseek-ai\/dsh-client-ui-primitives$/,
        replacement: fileURLToPath(new URL('../platform/src/standalone/dsh-primitives.ts', import.meta.url)),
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
