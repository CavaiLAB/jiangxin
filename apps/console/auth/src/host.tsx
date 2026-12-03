import { createContext, useContext, type ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { LoginCard } from './components/login-card.tsx'
import { accountConnectionsPlugin } from '@jx/connections/account'
import { authCodePlugin } from '@jx/auth-code'
import { authPasswordPlugin } from '@jx/auth-password'
import { authSsoPlugin } from '@jx/auth-sso'
import { authWechatPlugin } from '@jx/auth-wechat'
import { createStandaloneHost, type StandaloneHost, type ThemeScheme } from '@jx/platform/standalone'

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.auth.login-card': { readonly View: typeof LoginCard }
  }
}

/** 登录卡片负责品牌外壳与渠道切换，各渠道通过 jx.auth.channels 提供自己的视图。 */
export const loginCardPlugin = {
  name: 'jx.auth-login-card',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.provide('jx.auth.login-card', { View: LoginCard })
  },
}

/**
 * 装配认证页 Cordis 宿主：在构建期静态加载全部登录渠道插件（不允许运行时加载外部来源）。
 * 认证流程内核（入口校验、LoginTicket、顶层导航、工作空间选择、强制改密）仍由宿主页面掌握。
 */
export async function createAuthHost(options: {
  readonly theme?: ThemeScheme
  readonly mountSprite?: boolean
} = {}): Promise<StandaloneHost> {
  const host = createStandaloneHost({
    theme: options.theme ?? 'system',
    mountSprite: options.mountSprite ?? true,
  })
  await Promise.all([
    host.ctx.plugin(loginCardPlugin),
    host.ctx.plugin(accountConnectionsPlugin),
    host.ctx.plugin(authPasswordPlugin),
    host.ctx.plugin(authCodePlugin),
    host.ctx.plugin(authWechatPlugin),
    host.ctx.plugin(authSsoPlugin),
  ])
  return host
}

const AuthHostContext = createContext<StandaloneHost | null>(null)

export function AuthHostProvider({ host, children }: { host: StandaloneHost; children: ReactNode }) {
  return <AuthHostContext.Provider value={host}>{children}</AuthHostContext.Provider>
}

export function useAuthHost(): StandaloneHost {
  const host = useContext(AuthHostContext)
  if (!host) throw new Error('useAuthHost 要在 AuthHostProvider 里用')
  return host
}
