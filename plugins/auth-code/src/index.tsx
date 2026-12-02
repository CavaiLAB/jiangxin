import type { Context } from '@deepseek-ai/cordis'
import { Mail, Smartphone } from 'lucide-react'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { CodeLogin, type CodeMode } from './CodeLogin.tsx'
import { CompactCodeLogin } from './CompactCodeLogin.tsx'

export { CodeLogin, type CodeMode } from './CodeLogin.tsx'
export { CompactCodeLogin } from './CompactCodeLogin.tsx'

function SmsChannel(props: AuthChannelViewProps) {
  return props.compact ? <CompactCodeLogin mode="sms" {...props} compact={props.compact} /> : <CodeLogin mode="sms" {...props} />
}

function EmailChannel(props: AuthChannelViewProps) {
  return props.compact ? <CompactCodeLogin mode="email" {...props} compact={props.compact} /> : <CodeLogin mode="email" {...props} />
}

function RegisterChannel(props: AuthChannelViewProps) {
  return <CodeLogin mode="register" {...props} />
}

export const authCodePlugin = {
  name: 'jx.auth-code',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    const channels = ctx['jx.auth.channels']
    ctx.effect(() => {
      const disposers = [
        channels.register({
          id: 'sms',
          placement: 'tab',
          order: 20,
          label: t => t('method.phone'),
          unavailableKey: 'code.phoneUnavailable',
          available: methods => !!methods?.sms,
          View: SmsChannel,
          method: 'sms',
          compact: { label: t => t('compact.method.sms'), icon: () => <Smartphone aria-hidden="true" /> },
        }),
        channels.register({
          id: 'email',
          placement: 'secondary',
          order: 20,
          label: t => t('method.email'),
          titleKey: 'code.emailTitle',
          unavailableKey: 'code.emailUnavailable',
          icon: () => <Mail aria-hidden="true" className="jx-channel-icon" />,
          available: methods => !!methods?.email,
          View: EmailChannel,
          method: 'email',
          compact: { label: t => t('compact.method.email'), icon: () => <Mail aria-hidden="true" /> },
        }),
        channels.register({
          id: 'register',
          placement: 'action',
          order: 10,
          label: t => t('registration.open'),
          prompt: t => t('registration.prompt'),
          layoutWidth: 'focused',
          available: methods => !!methods?.registration,
          View: RegisterChannel,
        }),
      ]
      return () => {
        for (const dispose of disposers) dispose()
      }
    }, 'jx.auth-code: channels')
  },
}
