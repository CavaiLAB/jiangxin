import { createContext, useContext, type ReactNode } from 'react'
import {
  authLoginPlugin,
  mountAuthBundle,
  parseAuthBundleChannels,
  parseAuthBundleMode,
  type AuthBundleMode,
} from '@jx/auth-bundle'
import { wechatBindingPlugin } from '@jx/auth-wechat/account'
import { accountConnectionsPlugin } from '@jx/connections/account'
import type { AuthMethodId } from '@jx/platform/contracts'
import { createStandaloneHost, type StandaloneHost, type ThemeScheme } from '@jx/platform/standalone'

/** 兼容现有测试按插件名单独装配登录界面插件的导入别名。 */
export const loginCardPlugin = authLoginPlugin
export { authLoginPlugin }

/**
 * 装配认证页 Cordis 宿主：在构建期静态加载 @jx/auth-bundle 组合包（含登录界面插件、初始化向导插件、
 * 单机/集群部署初始化插件以及各独立登录渠道插件）。
 * 认证流程内核（入口校验、LoginTicket、顶层导航、工作空间选择、强制改密）仍由宿主页面掌握。
 */
export async function createAuthHost(options: {
  readonly theme?: ThemeScheme
  readonly mountSprite?: boolean
  readonly bundleMode?: AuthBundleMode
  readonly channels?: readonly AuthMethodId[]
} = {}): Promise<StandaloneHost> {
  const host = createStandaloneHost({
    theme: options.theme ?? 'system',
    mountSprite: options.mountSprite ?? true,
  })
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}
  host.ctx.provide('jx.auth.slots', host.slots)
  host.ctx.provide('jx.account.pages', host.pages)
  host.ctx.provide('jx.account.slots', host.slots)
  await Promise.all([
    host.ctx.plugin(wechatBindingPlugin),
    mountAuthBundle(host.ctx, {
      mode: options.bundleMode ?? parseAuthBundleMode(import.meta.env.VITE_JX_AUTH_BUNDLE),
      channels: options.channels ?? parseAuthBundleChannels(env.VITE_JX_AUTH_CHANNELS),
    }),
    host.ctx.plugin(accountConnectionsPlugin),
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
