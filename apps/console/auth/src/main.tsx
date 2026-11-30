import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'
import { I18nProvider } from './i18n/i18n.tsx'
import { ApiProvider } from './lib/api-context.tsx'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('页面里没有 #root')

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <ApiProvider>
        <App />
      </ApiProvider>
    </I18nProvider>
  </StrictMode>
)
