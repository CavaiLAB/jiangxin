import { createElement } from 'react'
import { LayoutDashboard } from 'lucide-react'
import { authCodePlugin } from '@jx/auth-code'
import { authPasswordPlugin } from '@jx/auth-password'
import { authSsoPlugin } from '@jx/auth-sso'
import { authWechatPlugin } from '@jx/auth-wechat'
import { connectorAdminPlugin } from '@jx/connections/admin'
import { integrationsPlugin } from '@jx/integrations'
import { modelServicesPlugin } from '@jx/model-services'
import { createStandaloneHost, type StandaloneHost } from '@jx/platform/standalone'
import type { ConsoleApi } from './api'
import { createConsoleHomeRoute } from './ConsoleHome'

/**
 * 装配管理端 Cordis 宿主：注入平台 API 服务并加载所有静态注册的管理端功能插件与同源认证渠道插件。
 */
export async function createConsoleHost(api: ConsoleApi): Promise<StandaloneHost> {
  const host = createStandaloneHost({ mountSprite: true })
  host.ctx.provide('jx.modelGatewayApi', api)
  host.ctx.provide('jx.integrationsApi', api)
  host.ctx.provide('jx.connectorAdminApi', api)
  host.pages.register({
    id: 'home',
    routes: ['home'],
    group: '工作台',
    label: '概览',
    order: 1,
    icon: () => createElement(LayoutDashboard, { 'aria-hidden': true }),
    Component: createConsoleHomeRoute(api),
  })
  await Promise.all([
    host.ctx.plugin(modelServicesPlugin),
    host.ctx.plugin(integrationsPlugin),
    host.ctx.plugin(connectorAdminPlugin),
    host.ctx.plugin(authPasswordPlugin),
    host.ctx.plugin(authCodePlugin),
    host.ctx.plugin(authWechatPlugin),
    host.ctx.plugin(authSsoPlugin),
  ])
  return host
}
