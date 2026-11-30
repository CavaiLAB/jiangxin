import type { Context } from '@deepseek-ai/cordis'
import { Mail } from 'lucide-react'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { CodeLogin, type CodeMode } from './CodeLogin.tsx'

export { CodeLogin, type CodeMode } from './CodeLogin.tsx'

function SmsChannel(props: AuthChannelViewProps) {
  return <CodeLogin mode="sms" {...props} />
}

function EmailChannel(props: AuthChannelViewProps) {
  return <CodeLogin mode="email" {...props} />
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
