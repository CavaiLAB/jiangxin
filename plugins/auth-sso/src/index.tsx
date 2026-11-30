import type { Context } from '@deepseek-ai/cordis'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { SsoConnectors } from './SsoConnectors.tsx'

export { SsoConnectors } from './SsoConnectors.tsx'

function SsoChannel(props: AuthChannelViewProps) {
  return <SsoConnectors {...props} />
}

export const authSsoPlugin = {
  name: 'jx.auth-sso',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.channels'].register({
      id: 'sso',
      placement: 'inline',
      order: 10,
      label: t => t('sso.button'),
      available: () => true,
      View: SsoChannel,
    }), 'jx.auth-sso: channel')
  },
}
