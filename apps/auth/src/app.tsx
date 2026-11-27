import { matchRoute } from './lib/entry.ts'
import { ConnectorPage } from './pages/connector-page.tsx'
import { InvalidEntry } from './pages/invalid-entry.tsx'
import { LoginPage } from './pages/login-page.tsx'
import { SelectTenantPage } from './pages/select-tenant-page.tsx'

/** 三个落点：/login、/login/select-tenant、/login/connector/{connectorId}；别的路径都是入口无效。 */
export function App({ pathname = window.location.pathname }: { pathname?: string }) {
  const route = matchRoute(pathname)
  switch (route.page) {
    case 'login':
      return <LoginPage />
    case 'select-tenant':
      return <SelectTenantPage />
    case 'connector':
      return <ConnectorPage connectorId={route.connectorId} />
    default:
      return <InvalidEntry />
  }
}
