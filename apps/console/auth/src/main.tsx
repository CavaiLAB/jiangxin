import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'
import { AuthHostProvider, createAuthHost } from './host.tsx'
import { I18nProvider } from './i18n/i18n.tsx'
import { ApiProvider } from './lib/api-context.tsx'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('页面里没有 #root')

const host = await createAuthHost()

createRoot(root).render(
  <StrictMode>
    <AuthHostProvider host={host}>
      <I18nProvider>
        <ApiProvider>
          <App />
        </ApiProvider>
      </I18nProvider>
    </AuthHostProvider>
  </StrictMode>
)
