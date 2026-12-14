import type { Context } from '@deepseek-ai/cordis'
import { Mail } from 'lucide-react'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { EmailLogin, type EmailMode } from './EmailLogin.tsx'
import { CompactEmailLogin } from './CompactEmailLogin.tsx'

export { EmailLogin, extractEmailDomain, isEmailDomainDisallowed, type EmailMode } from './EmailLogin.tsx'
export { CompactEmailLogin } from './CompactEmailLogin.tsx'

function EmailChannel(props: AuthChannelViewProps) {
  return props.compact ? <CompactEmailLogin {...props} compact={props.compact} /> : <EmailLogin mode="email" {...props} />
}

function RegisterChannel(props: AuthChannelViewProps) {
  return <EmailLogin mode="register" {...props} />
}

export interface AuthEmailPluginOptions {
  readonly includeRegistration?: boolean
}

export function createAuthEmailPlugin(options: AuthEmailPluginOptions = {}) {
  const includeRegistration = options.includeRegistration ?? true
  return {
    name: 'jx.auth-email',
    kunPluginId: 'kun.identity.auth.email',
    inject: ['jx.auth.channels'] as const,
    apply(ctx: Context) {
      const channels = ctx['jx.auth.channels']
      ctx.effect(() => {
        const disposers = [
          channels.register({
            id: 'email',
            kunPluginId: 'kun.identity.auth.email',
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
        ]
        if (includeRegistration) {
          disposers.push(
            channels.register({
              id: 'register',
              kunPluginId: 'kun.identity.auth.email',
              placement: 'action',
              order: 10,
              label: t => t('registration.open'),
              prompt: t => t('registration.prompt'),
              layoutWidth: 'focused',
              available: methods => !!methods?.registration,
              View: RegisterChannel,
            }),
          )
        }
        return () => {
          for (const dispose of disposers) dispose()
        }
      }, 'jx.auth-email: channels')
    },
  }
}

export const authEmailPlugin = createAuthEmailPlugin()
