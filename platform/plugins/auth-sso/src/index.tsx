import type { Context } from '@deepseek-ai/cordis'
import { Building2 } from 'lucide-react'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { SsoCompact } from './SsoCompact.tsx'
import { SsoConnectors } from './SsoConnectors.tsx'

export { SsoCompact } from './SsoCompact.tsx'
export { SsoConnectors } from './SsoConnectors.tsx'

function SsoChannel(props: AuthChannelViewProps) {
  return props.compact ? <SsoCompact {...props} compact={props.compact} /> : <SsoConnectors {...props} />
}

export const authSsoPlugin = {
  name: 'jx.auth-sso',
  kunPluginId: 'kun.identity.auth.sso',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.channels'].register({
      id: 'sso',
      kunPluginId: 'kun.identity.auth.sso',
      placement: 'inline',
      order: 10,
      label: t => t('sso.button'),
      available: methods => methods?.sso !== false,
      View: SsoChannel,
      method: 'sso',
      compact: { label: t => t('compact.method.sso'), icon: () => <Building2 aria-hidden="true" /> },
    }), 'jx.auth-sso: channel')
  },
}
