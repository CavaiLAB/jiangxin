import { connectorAdminPlugin } from '@jx/connections/admin'
import { integrationsPlugin } from '@jx/integrations'
import { modelServicesPlugin } from '@jx/model-services'
import { createStandaloneHost, type StandaloneHost } from '@jx/platform/standalone'
import type { ConsoleApi } from './api'

/**
 * 装配管理端 Cordis 宿主：注入平台 API 服务并加载所有静态注册的管理端功能插件。
 */
export async function createConsoleHost(api: ConsoleApi): Promise<StandaloneHost> {
  const host = createStandaloneHost({ mountSprite: true })
  host.ctx.provide('jx.modelGatewayApi', api)
  host.ctx.provide('jx.integrationsApi', api)
  host.ctx.provide('jx.connectorAdminApi', api)
  await Promise.all([
    host.ctx.plugin(modelServicesPlugin),
    host.ctx.plugin(integrationsPlugin),
    host.ctx.plugin(connectorAdminPlugin),
  ])
  return host
}
