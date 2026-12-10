import { createElement } from 'react'
import { BellRing, Bot, Building2, Coins, Cpu, LayoutDashboard, Plug, Puzzle, ShieldCheck, UsersRound } from 'lucide-react'
import { authCodePlugin } from '@jx/auth-code'
import { authPasswordPlugin } from '@jx/auth-password'
import { authSsoPlugin } from '@jx/auth-sso'
import { authWechatPlugin } from '@jx/auth-wechat'
import { connectorAdminPlugin } from '@jx/connections/admin'
import { inferencePlugin } from '@jx/inference'
import { integrationsPlugin } from '@jx/integrations'
import { modelServicesPlugin } from '@jx/model-services'
import { createStandaloneHost, type StandaloneHost } from '@jx/platform/standalone'
import type { ConsoleApi } from './api'
import { createConsoleHomeRoute } from './ConsoleHome'
import { AgentServices } from './pages/AgentServices'
import { DshRuntime } from './pages/DshRuntime'
import { McpServices } from './pages/McpServices'
import { PluginMarketplace } from './pages/PluginMarketplace'
import { UsageQuotas } from './pages/UsageQuotas'
import { OrganizationDirectory } from './pages/OrganizationDirectory'
import { Invitations } from './pages/Invitations'
import { RolesPermissions } from './pages/RolesPermissions'
import { AuditNotifications } from './pages/AuditNotifications'
import type { JxPageProps } from '@jx/platform/contracts'

const workbenches = [
  { id: 'agent-services', label: '智能服务', group: '智能中心', Icon: Bot, View: AgentServices, order: 40 },
  { id: 'dsh-runtime', label: 'DSH 运行时与插件', group: '智能中心', Icon: Cpu, View: DshRuntime, order: 41 },
  { id: 'mcp-services', label: 'MCP 服务', group: '智能中心', Icon: Plug, View: McpServices, order: 42 },
  { id: 'plugins', label: '插件市场', group: '智能中心', Icon: Puzzle, View: PluginMarketplace, order: 43 },
  { id: 'usage-quotas', label: '用量与额度档位', group: '智能中心', Icon: Coins, View: UsageQuotas, order: 44 },
  { id: 'org-directory', label: '组织管理', group: '系统权限', Icon: Building2, View: OrganizationDirectory, order: 50 },
  { id: 'invitations', label: '用户管理与邀请', group: '系统权限', Icon: UsersRound, View: Invitations, order: 51 },
  { id: 'roles-permissions', label: '角色与身份权限', group: '系统权限', Icon: ShieldCheck, View: RolesPermissions, order: 52 },
  { id: 'audit-notify', label: '日志审计与消息', group: '系统日志与消息', Icon: BellRing, View: AuditNotifications, order: 60 },
] as const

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
  const operations = api.operations ?? {}
  for (const { id, label, group, Icon, View, order } of workbenches) {
    host.pages.register({
      id, label, group, order,
      routes: id === 'invitations' ? [id, 'join-approvals', 'invitation-history', 'send-invitation'] : [id],
      icon: () => createElement(Icon, { 'aria-hidden': true }),
      Component: (props: JxPageProps) => createElement(View, { ...props, api: operations }),
    })
  }
  if (api.inference) {
    host.ctx.provide('jx.inferenceApi', api.inference)
    await host.ctx.plugin(inferencePlugin)
  }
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
