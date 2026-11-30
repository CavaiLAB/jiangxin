import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react'] },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'admin',
          include: ['admin/tests/**/*.test.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'auth',
          environment: 'jsdom',
          include: ['auth/tests/**/*.test.{ts,tsx}'],
          setupFiles: ['auth/tests/setup.ts'],
          restoreMocks: true,
        },
      },
    ],
  },
})
