import { readFileSync } from 'node:fs'
import { profilePlugin } from '../../tools/compose-profile.mjs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const dshPrimitivesEntry = fileURLToPath(new URL('../../packages/platform/src/standalone/dsh-primitives.ts', import.meta.url))

export default defineConfig({
  root: fileURLToPath(new URL('./admin', import.meta.url)),
  base: '/admin/',
  define: {
    'import.meta.env.JX_CONSOLE_IDENTITY_ORIGIN': JSON.stringify(process.env.JX_CONSOLE_IDENTITY_ORIGIN || ''),
    'import.meta.env.JX_ASPIRE_LOGIN_PORT': JSON.stringify(readFileSync(new URL('../../tools/dev-env/aspire/login-port', import.meta.url), 'utf8').trim()),
  },
  plugins: [profilePlugin(), react(), tailwindcss()],
  resolve: {
    alias: [{ find: /^@deepseek-ai\/dsh-client-ui-primitives$/, replacement: dshPrimitivesEntry }],
    dedupe: ['react', 'react-dom', 'lucide-react'],
  },
  server: { host: '127.0.0.1', fs: { allow: [repoRoot] } },
  build: {
    outDir: fileURLToPath(new URL('./dist/admin', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    target: 'es2022',
  },
})
