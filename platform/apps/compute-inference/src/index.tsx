import manifest from '../application.json'
import type { ComponentType } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import {
  Activity,
  BarChart3,
  Blocks,
  Cpu,
  Files,
  Layers3,
  LayoutDashboard,
  LockKeyhole,
  Radio,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  COMPUTE_INFERENCE_APP_CODE,
  createComputeInferenceApi,
  type AppGrantsOverview,
  type AppRoleGrantView,
  type ComputeInferenceApi,
  type ComputeInferenceSpaceItem,
  type PlatformModelRole,
  type PlatformModelRolesOverview,
  type SaveAppRoleGrantInput,
} from './client'
import { FilesView } from './inference/analysis'
import { permissionName, type InferenceApi, type Permission } from './inference/api'
import { DeploymentsView } from './inference/deployments'
import { makeInferencePage } from './inference/index'
import { LimitsView } from './inference/limits'
import { ComputeView, MonitoringView, OverviewView, UsageView } from './inference/views'
import type { ModelGatewayApi } from './model/api'
import { createModelServicesRoute } from './model/model-page'
import { createPlayground } from './model/playground'
import { createVaultRoute } from './model/vault-page'
import { computeInferencePermissionLabels, createComputeInferencePermissionsPage } from './permissions'

export * from './model/index'
export type * from './inference/api'
export {
  COMPUTE_INFERENCE_APP_CODE,
  computeInferencePermissionLabels,
  createComputeInferenceApi,
  makeInferencePage,
  permissionName,
  type AppGrantsOverview,
  type AppRoleGrantView,
  type ComputeInferenceApi,
  type ComputeInferenceSpaceItem,
  type PlatformModelRole,
  type PlatformModelRolesOverview,
  type SaveAppRoleGrantInput,
}

const computeInferenceRouteIds = manifest.menus.map(m => m.id)

const legacyInferenceOnlyIds = [
  'inference-overview',
  'inference-monitor',
  'inference-usage',
  'inference-compute',
  'inference-files',
  'inference-deployments',
  'inference-limits',
] as const

export type InferenceRoute = (typeof legacyInferenceOnlyIds)[number]
export type ComputeInferenceRoute =
  | 'models'
  | 'models-playground'
  | 'vault'
  | InferenceRoute
  | 'inference-permissions'

export function isInferenceRoute(route: unknown): route is InferenceRoute {
  return typeof route === 'string' && (legacyInferenceOnlyIds as readonly string[]).includes(route)
}

export function isComputeInferenceRoute(route: unknown): route is ComputeInferenceRoute {
  return typeof route === 'string' && computeInferenceRouteIds.includes(route)
}

type HostContextExtras = Partial<{
  'jx.computeInferenceApi': ComputeInferenceApi
  'jx.modelGatewayApi': ModelGatewayApi
  'jx.inferenceApi': InferenceApi
  'jx.operationsApi': {
    platformModelRoles?(signal?: AbortSignal): Promise<PlatformModelRolesOverview>
    savePlatformModelRole?(role: PlatformModelRole): Promise<void>
    spaces?(signal?: AbortSignal): Promise<{ items: ComputeInferenceSpaceItem[] }>
    appGrants?(tenantId: string, appCode: string, signal?: AbortSignal): Promise<AppGrantsOverview>
    saveAppRoleGrant?(tenantId: string, appCode: string, input: SaveAppRoleGrantInput): Promise<AppGrantsOverview>
  }
}>

function resolveComputeInferenceApi(ctx: Context): {
  api: ComputeInferenceApi
  hasHostInference: boolean
  hasHostPlayground: boolean
  hasHostVault: boolean
} {
  const extras = ctx as Context & HostContextExtras
  const base = extras['jx.computeInferenceApi'] ?? createComputeInferenceApi()
  const hostModel = extras['jx.modelGatewayApi']
  const hostInference = extras['jx.inferenceApi']
  const hostOps = extras['jx.operationsApi']

  const mergedModel: ModelGatewayApi = hostModel ? { ...base.model, ...hostModel } : base.model
  const mergedInference: InferenceApi | undefined = hostInference ?? base.inference

  const api: ComputeInferenceApi = {
    ...base,
    model: mergedModel,
    inference: mergedInference,
    platformModelRoles: hostOps?.platformModelRoles
      ? signal => hostOps.platformModelRoles!(signal)
      : base.platformModelRoles,
    savePlatformModelRole: hostOps?.savePlatformModelRole
      ? role => hostOps.savePlatformModelRole!(role)
      : base.savePlatformModelRole,
    spaces: hostOps?.spaces ? signal => hostOps.spaces!(signal) : base.spaces,
    appGrants: hostOps?.appGrants
      ? (tenantId, signal) => hostOps.appGrants!(tenantId, COMPUTE_INFERENCE_APP_CODE, signal)
      : base.appGrants,
    saveAppRoleGrant: hostOps?.saveAppRoleGrant
      ? (tenantId, input) => hostOps.saveAppRoleGrant!(tenantId, COMPUTE_INFERENCE_APP_CODE, input)
      : base.saveAppRoleGrant,
  }

  return {
    api,
    hasHostInference: extras['jx.inferenceApi'] !== undefined || !hostModel,
    hasHostPlayground: Boolean(mergedModel.playgroundModels && mergedModel.playgroundChat),
    hasHostVault: Boolean(mergedModel.vaultItems),
  }
}

interface MenuMountSpec {
  id: ComputeInferenceRoute
  menuCode: string
  label: string
  Icon: LucideIcon
  permission?: string
  audience?: 'workspace'
  enabled: boolean
  Component: ComponentType<JxPageProps>
}

export const computeInferencePlugin = {
  name: 'jx.compute-inference',
  inject: ['jx.pages'] as const,
  apply(ctx: Context) {
    const { api, hasHostInference, hasHostPlayground, hasHostVault } = resolveComputeInferenceApi(ctx)

    const byId: Record<
      ComputeInferenceRoute,
      {
        Icon: LucideIcon
        permission?: Permission
        audience?: 'workspace'
        enabled: boolean
        make: () => ComponentType<JxPageProps>
      }
    > = {
      models: {
        Icon: Blocks,
        enabled: true,
        make: () =>
          createModelServicesRoute(api.model, () => Boolean(ctx['jx.pages'].findByRoute('inference-deployments'))),
      },
      'models-playground': {
        Icon: Radio,
        audience: 'workspace',
        enabled: hasHostPlayground,
        make: () => createPlayground(api.model),
      },
      vault: {
        Icon: LockKeyhole,
        enabled: hasHostVault,
        make: () => createVaultRoute(api.model),
      },
      'inference-overview': {
        Icon: LayoutDashboard,
        permission: 'compute:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '算力概览', 'compute:read', OverviewView),
      },
      'inference-monitor': {
        Icon: Activity,
        permission: 'compute:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '实时监控', 'compute:read', MonitoringView),
      },
      'inference-compute': {
        Icon: Cpu,
        permission: 'compute:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '计算资源', 'compute:read', ComputeView),
      },
      'inference-files': {
        Icon: Files,
        permission: 'model-file:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '模型文件', 'model-file:read', FilesView),
      },
      'inference-deployments': {
        Icon: Layers3,
        permission: 'deployment:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '推理服务', 'deployment:read', DeploymentsView),
      },
      'inference-usage': {
        Icon: BarChart3,
        permission: 'usage:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '用量分析', 'usage:read', UsageView, false),
      },
      'inference-limits': {
        Icon: Wallet,
        permission: 'limit:read',
        enabled: hasHostInference,
        make: () => makeInferencePage(api.inference, '积分额度', 'limit:read', LimitsView, false),
      },
      'inference-permissions': {
        Icon: ShieldCheck,
        enabled: true,
        make: () => createComputeInferencePermissionsPage(api),
      },
    }

    const specs: MenuMountSpec[] = manifest.menus.map(m => {
      const id = m.id as ComputeInferenceRoute
      const def = byId[id]
      if (!def) throw new Error('算力与推理清单缺少视图定义 ' + m.id)
      return {
        id,
        menuCode: m.code,
        label: m.name,
        Icon: def.Icon,
        permission: def.permission ? permissionName(def.permission) : undefined,
        audience: def.audience,
        enabled: def.enabled,
        Component: def.make(),
      }
    })

    specs.forEach(({ id, menuCode, label, Icon, permission, audience, enabled, Component }, index) => {
      if (!enabled) return
      ctx.effect(
        () =>
          ctx['jx.pages'].register({
            id,
            routes: [id],
            appCode: COMPUTE_INFERENCE_APP_CODE,
            menuCode,
            group: manifest.name,
            label,
            order: 120 + index,
            permission,
            audience,
            icon: () => <Icon aria-hidden="true" />,
            Component,
          }),
        'jx.compute-inference: ' + id,
      )
    })
  },
}

export default computeInferencePlugin
