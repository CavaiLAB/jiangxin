import { nativeApplications } from './applications'
import { createElement } from 'react'
import {
  Activity, AppWindow, BarChart3, BellRing, Bot, Building2, Coins, Cpu, FileCog, GitFork, IdCard, LayoutDashboard, LockKeyhole,
  Network, Puzzle, ShieldCheck, UserCog, UserRound,
} from 'lucide-react'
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
import { ActionsManagement } from './pages/ActionsManagement'
import { AgentServices } from './pages/AgentServices'
import { AiUsageAnalytics } from './pages/AiUsageAnalytics'
import { AppCenter } from './pages/AppCenter'
import { AuditNotifications } from './pages/AuditNotifications'
import { DataReports } from './pages/DataReports'
import { DshRuntime } from './pages/DshRuntime'
import { IdentitiesManagement } from './pages/IdentitiesManagement'
import { MenusManagement } from './pages/MenusManagement'
import { OrganizationDirectory } from './pages/OrganizationDirectory'
import { PermissionGroups } from './pages/PermissionGroups'
import { PermissionsManagement } from './pages/PermissionsManagement'
import { PluginMarketplace } from './pages/PluginMarketplace'
import { RolesManagement } from './pages/RolesManagement'
import { UsageQuotas } from './pages/UsageQuotas'
import { UsersManagement } from './pages/UsersManagement'
import { WeaverConnector } from './pages/WeaverConnector'
import type { JxPageProps } from '@jx/platform/contracts'

const workbenches = [
  { id: 'weaver-connector', routes: ['weaver-connector'], label: '泛微 OA 连接器', group: '企业目录与认证', Icon: Building2, View: WeaverConnector, order: 35 },
  { id: 'agent-services', routes: ['agent-services'], label: '智能服务', group: '智能中心', Icon: Bot, View: AgentServices, order: 40 },
  { id: 'dsh-runtime', routes: ['dsh-runtime'], label: 'DSH 运行时与插件', group: '智能中心', Icon: Cpu, View: DshRuntime, order: 41 },
  { id: 'plugins', routes: ['plugins', 'mcp-services'], label: '插件中心', group: '智能中心', Icon: Puzzle, View: PluginMarketplace, order: 42 },
  { id: 'data-reports', routes: ['data-reports'], label: '数据报表', group: '智能中心', Icon: BarChart3, View: DataReports, order: 43 },
  { id: 'ai-usage-analytics', routes: ['ai-usage-analytics'], label: 'AI 用量分析', group: '智能中心', Icon: Activity, View: AiUsageAnalytics, order: 44 },
  { id: 'usage-quotas', routes: ['usage-quotas'], label: '用量与额度档位', group: '智能中心', Icon: Coins, View: UsageQuotas, order: 45 },
  { id: 'org-directory', routes: ['org-directory'], label: '组织管理', group: '系统权限', Icon: Network, View: OrganizationDirectory, order: 50 },
  { id: 'users', routes: ['users', 'invitations', 'manager-invitation', 'join-approvals', 'invitation-history', 'send-invitation'], label: '用户管理', group: '系统权限', Icon: UserRound, View: UsersManagement, order: 51 },
  { id: 'roles', routes: ['roles', 'roles-permissions'], label: '角色管理', group: '系统权限', Icon: UserCog, View: RolesManagement, order: 52 },
  { id: 'identities', routes: ['identities'], label: '身份管理', group: '系统权限', Icon: IdCard, View: IdentitiesManagement, order: 53 },
  { id: 'permissions', routes: ['permissions'], label: '权限管理', group: '系统权限', Icon: LockKeyhole, View: PermissionsManagement, order: 54 },
  { id: 'permission-groups', routes: ['permission-groups'], label: '权限集合', group: '系统权限', Icon: ShieldCheck, View: PermissionGroups, order: 55 },
  { id: 'actions', routes: ['actions'], label: '动作管理', group: '系统权限', Icon: GitFork, View: ActionsManagement, order: 56 },
  { id: 'menus', routes: ['menus'], label: '菜单管理', group: '系统权限', Icon: FileCog, View: MenusManagement, order: 57 },
  { id: 'audit-notify', routes: ['audit-notify'], label: '日志审计与消息', group: '系统日志与消息', Icon: BellRing, View: AuditNotifications, order: 60 },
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
  host.pages.register({
    id: 'app-center',
    label: '应用中心',
    group: '应用中心',
    order: 10,
    routes: ['app-center'],
    icon: () => createElement(AppWindow, { 'aria-hidden': true }),
    Component: (props: JxPageProps) => createElement(AppCenter, { ...props, api: operations, oidcApplications: api.applications }),
  })
  for (const { id, routes, label, group, Icon, View, order } of workbenches) {
    host.pages.register({
      id,
      label,
      group,
      order,
      routes,
      icon: () => createElement(Icon, { 'aria-hidden': true }),
      Component: (props: JxPageProps) => createElement(View, { ...props, api: operations }),
    })
  }
  if (api.inference) {
    host.ctx.provide('jx.inferenceApi', api.inference)
    await host.ctx.plugin(inferencePlugin)
  }
  for (const app of nativeApplications) {
    host.ctx.provide(app.service, api.applicationClients?.[app.clientKey] ?? app.createClient())
  }
  await Promise.all([
    ...nativeApplications.map(app => host.ctx.plugin(app.plugin)),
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
