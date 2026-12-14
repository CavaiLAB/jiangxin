import { AccountPasswordPage } from './pages/account-password.tsx'
import { AuthLayout } from './components/auth-layout.tsx'
import { useAuthHost } from './host.tsx'
import { useApi } from './lib/api-context.tsx'
import { AccountConnectionsPage } from './pages/account-connections.tsx'
import { matchRoute } from './lib/entry.ts'
import { ConnectorPage } from './pages/connector-page.tsx'
import { ConsentPage } from './pages/consent-page.tsx'
import { InvalidEntry } from './pages/invalid-entry.tsx'
import { FirstRunPage } from './pages/first-run-page.tsx'
import { InvitePage } from './pages/invite-page.tsx'
import { LoginPage } from './pages/login-page.tsx'
import { SelectTenantPage } from './pages/select-tenant-page.tsx'

function AccountWechatPage() {
  const View = useAuthHost().ctx['jx.account.wechat']
  const api = useApi()
  return <AuthLayout><View api={api} /></AuthLayout>
}

/** 认证页族含首次安装、账号登录、租户选择、确认登录和外部身份回调。 */
export function App({ pathname = window.location.pathname }: { pathname?: string }) {
  const route = matchRoute(pathname)
  switch (route.page) {
    case 'account-password':
      return <AccountPasswordPage />
    case 'account-wechat': return <AccountWechatPage />
    case 'account-connections':
      return <AccountConnectionsPage />
    case 'setup':
      return <FirstRunPage />
    case 'login':
      return <LoginPage />
    case 'invite':
      return <InvitePage />
    case 'select-tenant':
      return <SelectTenantPage />
    case 'consent':
      return <ConsentPage />
    case 'connector':
      return <ConnectorPage connectorId={route.connectorId} />
    default:
      return <InvalidEntry />
  }
}
