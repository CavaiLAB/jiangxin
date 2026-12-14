import type { Context } from '@deepseek-ai/cordis'
import { authEmailPlugin, createAuthEmailPlugin } from '@jx/auth-email'
import { authLoginPlugin } from '@jx/auth-login'
import { authPasswordPlugin } from '@jx/auth-password'
import { authSetupPlugin } from '@jx/auth-setup'
import { authSetupClusterPlugin } from '@jx/auth-setup-cluster'
import { authSetupStandalonePlugin } from '@jx/auth-setup-standalone'
import { authSmsPlugin } from '@jx/auth-sms'
import { authSsoPlugin } from '@jx/auth-sso'
import { authWechatPlugin } from '@jx/auth-wechat/auth'
import type { AuthMethodId, AuthPluginBundleDescriptor } from '@jx/platform/contracts'

export {
  authEmailPlugin,
  authLoginPlugin,
  authPasswordPlugin,
  authSetupClusterPlugin,
  authSetupPlugin,
  authSetupStandalonePlugin,
  authSmsPlugin,
  authSsoPlugin,
  authWechatPlugin,
  createAuthEmailPlugin,
}

export type AuthBundleMode = 'standalone' | 'cluster' | 'all'

export interface MountAuthBundleOptions {
  readonly mode?: AuthBundleMode
  readonly channels?: readonly AuthMethodId[]
  readonly includeRegistration?: boolean
}

export const authStandaloneBundle: AuthPluginBundleDescriptor = {
  id: 'auth-standalone',
  name: '单机版认证与初始化组合包',
  kunBundleId: 'kun.bundle.auth-standalone',
  kunPlugins: [
    'kun.identity.setup',
    'kun.identity.setup.standalone',
    'kun.identity.auth.password',
    'kun.identity.auth.email',
    'kun.identity.auth.sms',
    'kun.identity.auth.wechat',
    'kun.identity.auth.sso',
  ],
  frontendPackages: [
    '@jx/auth-login',
    '@jx/auth-setup',
    '@jx/auth-setup-standalone',
    '@jx/auth-password',
    '@jx/auth-email',
    '@jx/auth-sms',
    '@jx/auth-wechat',
    '@jx/auth-sso',
  ],
}

export const authClusterBundle: AuthPluginBundleDescriptor = {
  id: 'auth-cluster',
  name: '集群版认证与初始化组合包',
  kunBundleId: 'kun.bundle.auth-cluster',
  kunPlugins: [
    'kun.identity.setup',
    'kun.identity.setup.cluster',
    'kun.identity.auth.password',
    'kun.identity.auth.email',
    'kun.identity.auth.sms',
    'kun.identity.auth.wechat',
    'kun.identity.auth.sso',
  ],
  frontendPackages: [
    '@jx/auth-login',
    '@jx/auth-setup',
    '@jx/auth-setup-cluster',
    '@jx/auth-password',
    '@jx/auth-email',
    '@jx/auth-sms',
    '@jx/auth-wechat',
    '@jx/auth-sso',
  ],
}

export function parseAuthBundleMode(raw: string | undefined): AuthBundleMode {
  if (raw === 'standalone' || raw === 'cluster') return raw
  return 'all'
}

export function parseAuthBundleChannels(raw: string | undefined): readonly AuthMethodId[] | undefined {
  if (!raw || !raw.trim()) return undefined
  const allowed = new Set<AuthMethodId>(['password', 'email', 'sms', 'wechat', 'sso'])
  const parsed = raw
    .split(',')
    .map(item => item.trim() as AuthMethodId)
    .filter(item => allowed.has(item))
  return parsed.length > 0 ? parsed : undefined
}

export async function mountAuthBundle(ctx: Context, options: MountAuthBundleOptions = {}): Promise<void> {
  const mode = options.mode ?? 'all'
  const channelSet = options.channels ? new Set<AuthMethodId>(options.channels) : null
  const enabled = (id: AuthMethodId) => (channelSet ? channelSet.has(id) : true)

  const tasks: unknown[] = [
    ctx.plugin(authLoginPlugin),
    ctx.plugin(authSetupPlugin),
  ]

  if (mode === 'standalone' || mode === 'all') {
    tasks.push(ctx.plugin(authSetupStandalonePlugin))
  }
  if (mode === 'cluster' || mode === 'all') {
    tasks.push(ctx.plugin(authSetupClusterPlugin))
  }

  if (enabled('password')) {
    tasks.push(ctx.plugin(authPasswordPlugin))
  }
  if (enabled('email')) {
    tasks.push(
      ctx.plugin(
        options.includeRegistration === undefined
          ? authEmailPlugin
          : createAuthEmailPlugin({ includeRegistration: options.includeRegistration }),
      ),
    )
  }
  if (enabled('sms')) {
    tasks.push(ctx.plugin(authSmsPlugin))
  }
  if (enabled('wechat')) {
    tasks.push(ctx.plugin(authWechatPlugin))
  }
  if (enabled('sso')) {
    tasks.push(ctx.plugin(authSsoPlugin))
  }

  await Promise.all(tasks)
}
