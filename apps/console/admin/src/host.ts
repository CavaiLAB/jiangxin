import { createVaultPlugin } from '@jx/vault/admin'
import { applicationManifests, nativeApplications } from './applications'
import { createElement } from 'react'
import {
  AppWindow, BellRing, Building2, FileCog, GitFork, IdCard, LayoutDashboard, LockKeyhole,
  Network, ShieldCheck, UserCog, UserRound,
} from 'lucide-react'
import {
  mountAuthBundle,
  parseAuthBundleChannels,
  parseAuthBundleMode,
  type AuthBundleMode,
} from '@jx/auth-bundle'
import { connectorAdminPlugin } from '@jx/connections/admin'
import { integrationsPlugin } from '@jx/integrations'
import type { AuthMethodId, JxPageProps } from '@jx/platform/contracts'
import { createStandaloneHost, type StandaloneHost } from '@jx/platform/standalone'
import type { ConsoleApi } from './api'
import { createConsoleHomeRoute } from './ConsoleHome'
import { ActionsManagement } from './pages/ActionsManagement'
import { AppCenter } from './pages/AppCenter'
import { AuditNotifications } from './pages/AuditNotifications'
import { IdentitiesManagement } from './pages/IdentitiesManagement'
import { MenusManagement } from './pages/MenusManagement'
import { OrganizationDirectory } from './pages/OrganizationDirectory'
import { PermissionGroups } from './pages/PermissionGroups'
import { PermissionsManagement } from './pages/PermissionsManagement'
import { RolesManagement } from './pages/RolesManagement'
import { UsersManagement } from './pages/UsersManagement'
import { WeaverConnector } from './pages/WeaverConnector'

const baseSystemWorkbenches = [
  { id: 'weaver-connector', routes: ['weaver-connector'], label: '泛微 OA 连接器', group: '企业目录与认证', Icon: Building2, View: WeaverConnector, order: 35 },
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

export interface CreateConsoleHostOptions {
  readonly authBundleMode?: AuthBundleMode
  readonly authChannels?: readonly AuthMethodId[]
}

/**
 * 装配「匠心工业平台」底座 Cordis 宿主：
 * 最低配置只固化控制台、应用中心、集成中心、系统管理（基础权限系统与单机日志）以及 @jx/auth-bundle 认证与初始化插件组合包；
 * 算力与推理、智能中心、OTA 软件市场、K3s 节点可观测等均作为 platform/apps/* 原生应用插件通过应用中心插拔与自治授权。
 */
export async function createConsoleHost(api: ConsoleApi, options: CreateConsoleHostOptions = {}): Promise<StandaloneHost> {
  const host = createStandaloneHost({ mountSprite: true })
  host.ctx.provide('jx.admin.pages', host.pages)
  host.ctx.provide('jx.admin.slots', host.slots)
  const operations = api.operations ?? {}
  host.ctx.provide('jx.integrationsApi', api)
  host.ctx.provide('jx.connectorAdminApi', api)
  host.ctx.provide('jx.modelGatewayApi', api)
  if (api.inference) {
    host.ctx.provide('jx.inferenceApi', api.inference)
  }
  ;(host.ctx as unknown as Record<string, unknown>)['jx.operationsApi'] = operations

  host.pages.register({
    id: 'home',
    routes: ['home'],
    group: '工作台',
    label: '概览',
    order: 1,
    icon: () => createElement(LayoutDashboard, { 'aria-hidden': true }),
    Component: createConsoleHomeRoute(api),
  })
  host.pages.register({
    id: 'app-center',
    label: '应用中心',
    group: '应用中心',
    order: 10,
    routes: ['app-center'],
    icon: () => createElement(AppWindow, { 'aria-hidden': true }),
    Component: (props: JxPageProps) => createElement(AppCenter, { ...props, api: operations, oidcApplications: api.applications }),
  })
  for (const { id, routes, label, group, Icon, View, order } of baseSystemWorkbenches) {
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
  for (const app of nativeApplications) {
    host.ctx.provide(app.service, api.applicationClients?.[app.clientKey] ?? app.createClient())
  }
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}
  await Promise.all([
    ...nativeApplications.map(app => host.ctx.plugin(app.plugin)),
    host.ctx.plugin(createVaultPlugin(api, applicationManifests.get('compute_inference'))),
    host.ctx.plugin(integrationsPlugin),
    host.ctx.plugin(connectorAdminPlugin),
    mountAuthBundle(host.ctx, {
      mode: options.authBundleMode ?? parseAuthBundleMode(import.meta.env.VITE_JX_AUTH_BUNDLE),
      channels: options.authChannels ?? parseAuthBundleChannels(env.VITE_JX_AUTH_CHANNELS),
    }),
  ])
  return host
}
