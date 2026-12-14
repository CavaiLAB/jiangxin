import type { Context } from '@deepseek-ai/cordis'
import type { AuthCardLoginProps, AuthConsoleLoginProps } from '@jx/platform/contracts'
import { CardLoginView } from './CardLoginView.tsx'
import { ConsoleLoginView } from './ConsoleLoginView.tsx'

export { CardLoginView } from './CardLoginView.tsx'
export { ConsoleLoginView } from './ConsoleLoginView.tsx'

export const authLoginPlugin = {
  name: 'jx.auth-login',
  kunPluginId: 'kun.identity.auth.ui',
  inject: ['jx.auth.login', 'jx.auth.channels'] as const,
  apply(ctx: Context) {
    const login = ctx['jx.auth.login']
    const channels = ctx['jx.auth.channels']
    function BoundCardView(props: AuthCardLoginProps) {
      return <CardLoginView {...props} channelsService={channels} />
    }
    function BoundConsoleView(props: AuthConsoleLoginProps) {
      return <ConsoleLoginView {...props} channelsService={channels} />
    }
    ctx.effect(() => login.register({
      id: 'default',
      kunPluginId: 'kun.identity.auth.ui',
      CardView: BoundCardView,
      ConsoleView: BoundConsoleView,
    }), 'jx.auth-login: surface')
  },
}
