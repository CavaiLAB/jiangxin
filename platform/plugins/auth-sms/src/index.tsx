import type { Context } from '@deepseek-ai/cordis'
import { Smartphone } from 'lucide-react'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { SmsLogin } from './SmsLogin.tsx'
import { CompactSmsLogin } from './CompactSmsLogin.tsx'

export { SmsLogin } from './SmsLogin.tsx'
export { CompactSmsLogin } from './CompactSmsLogin.tsx'

function SmsChannel(props: AuthChannelViewProps) {
  return props.compact ? <CompactSmsLogin {...props} compact={props.compact} /> : <SmsLogin {...props} />
}

export const authSmsPlugin = {
  name: 'jx.auth-sms',
  kunPluginId: 'kun.identity.auth.sms',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.channels'].register({
      id: 'sms',
      kunPluginId: 'kun.identity.auth.sms',
      placement: 'tab',
      order: 20,
      label: t => t('method.phone'),
      unavailableKey: 'code.phoneUnavailable',
      available: methods => !!methods?.sms,
      View: SmsChannel,
      method: 'sms',
      compact: { label: t => t('compact.method.sms'), icon: () => <Smartphone aria-hidden="true" /> },
    }), 'jx.auth-sms: channel')
  },
}
