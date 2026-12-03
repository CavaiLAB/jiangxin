import type { ReactNode } from 'react'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import type { StandaloneHost } from '@jx/platform/standalone'
import { App } from '../src/app.tsx'
import { AuthHostProvider, createAuthHost } from '../src/host.tsx'
import { I18nProvider, type Locale } from '../src/i18n/i18n.tsx'
import type { IdentityApi } from '../src/lib/api.ts'
import { ApiProvider } from '../src/lib/api-context.tsx'
import { navigation } from '../src/lib/navigation.ts'

/** 授权请求：jsdom 的页面在 http://localhost:3000，相对地址同源。 */
export const AUTHORIZE = '/connect/authorize?client_id=jx-shell&response_type=code&redirect_uri=https%3A%2F%2Fapp.example.test%2Fcb&state=s1&code_challenge=c1&code_challenge_method=S256&scope=openid'

/** 系统浏览器里的桌面授权，部署方已自定义客户端编号和回调路径。 */
export const DESKTOP_AUTHORIZE = '/connect/authorize?' + new URLSearchParams({
  client_id: 'plant-client', response_type: 'code', redirect_uri: 'http://127.0.0.1:53124/company/callback',
  scope: 'openid', state: 's1', nonce: 'n1', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', display: 'page',
}).toString()

/** 默认静态装配好的认证页 Cordis 宿主（四个渠道插件均已注册）。 */
const defaultHost = await createAuthHost({ mountSprite: false })

/** 把地址换到 url，再渲染整个应用（或给定的节点）。 */
export function renderAt(url: string, api: IdentityApi, options: { locale?: Locale; node?: ReactNode; host?: StandaloneHost } = {}) {
  window.history.replaceState(null, '', url)
  const user = userEvent.setup()
  const view = render(
    <AuthHostProvider host={options.host ?? defaultHost}>
      <I18nProvider initial={options.locale ?? 'zh-CN'}>
        <ApiProvider api={api}>{options.node ?? <App />}</ApiProvider>
      </I18nProvider>
    </AuthHostProvider>
  )
  return { user, ...view }
}

/** 顶层跳转换成记录器。 */
export function spyNavigation() {
  return {
    assign: vi.spyOn(navigation, 'assign').mockImplementation(() => {}),
    replace: vi.spyOn(navigation, 'replace').mockImplementation(() => {}),
  }
}
