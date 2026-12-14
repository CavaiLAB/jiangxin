import { applicationManifests, applicationRoutes } from './applications'
import { isComputeInferenceRoute, isInferenceRoute, type ComputeInferenceRoute, type InferenceRoute } from '@jx/compute-inference'
import { isIntelligenceRoute, type IntelligenceRoute } from '@jx/intelligence-center'
import { useCallback, useEffect, useState, type MouseEvent } from 'react'

export type IntegrationTab = 'providers' | 'sms' | 'email'
export type SystemParamTab = 'system-params' | 'portal-branding' | 'schedule-settings' | 'log-settings'
export type SystemStrategyTab = 'system-strategy' | 'password-policy' | 'login-methods'
export const workbenchRoutes = [
  'app-center',
  'org-directory',
  'users',
  'invitations',
  'roles',
  'roles-permissions',
  'identities',
  'permissions',
  'permission-groups',
  'actions',
  'menus',
  'weaver-connector',
  'audit-notify',
] as const
export type WorkbenchRoute = typeof workbenchRoutes[number]
function isWorkbenchRoute(section: string | null): section is WorkbenchRoute {
  return (workbenchRoutes as readonly (string | null)[]).includes(section)
}

export type PluginAppRoute = string & { readonly __applicationRoute: unique symbol }

export function isPluginAppRoute(section: string | null): section is PluginAppRoute {
  return typeof section === 'string' && (applicationRoutes.has(section) || /^app:[a-z0-9._-]+:[a-z0-9._-]+$/.test(section))
}

export function currentStandaloneApp(): string | null {
  if (typeof location === 'undefined') return null
  const app = new URLSearchParams(location.search).get('app')?.trim() ?? ''
  return /^[a-zA-Z][a-zA-Z0-9._-]{1,47}$/.test(app) ? app : null
}

export function defaultPluginRouteForApp(appCode: string, entryUrl?: string | null): string {
  // 按服务端已登记的分拆入口跳转，不直接导航到接口返回的任意地址。
  if (appCode === 'ai_gateway' && applicationRoutes.has('models')) return 'models'
  if (appCode === 'compute_inference' && entryUrl === '/admin/?app=compute_inference&section=inference-overview' &&
    applicationRoutes.has('inference-overview')) return 'inference-overview'
  return applicationManifests.get(appCode)?.entryRoute ?? 'app:' + appCode + ':overview'
}

export function standaloneAppUrl(appCode: string, section?: string): string {
  const target = section || defaultPluginRouteForApp(appCode)
  return `/admin/?app=${encodeURIComponent(appCode)}&section=${encodeURIComponent(target)}`
}

export type ConsoleRoute =
  | InferenceRoute
  | ComputeInferenceRoute
  | IntelligenceRoute
  | WorkbenchRoute
  | PluginAppRoute
  | 'manager-invitation'
  | 'join-approvals'
  | 'invitation-history'
  | 'send-invitation'
  | 'home'
  | 'enterprise'
  | SystemParamTab
  | SystemStrategyTab
  | 'auth-apps'
  | 'models'
  | 'models-playground'
  | 'vault'
  | 'connectors'
  | IntegrationTab

export function currentRoute(): ConsoleRoute {
  const query = new URLSearchParams(location.search)
  const section = query.get('section')
  if (section === 'invitations' || section === 'users') {
    const view = query.get('view')
    if (view === 'invite') return 'manager-invitation'
    if (view === 'history') return 'invitation-history'
    if (view === 'approvals') return 'join-approvals'
    if (view === 'send') return 'send-invitation'
    return section
  }
  if (isInferenceRoute(section)) return section
  if (isComputeInferenceRoute(section)) return section
  if (isIntelligenceRoute(section)) return section
  if (isWorkbenchRoute(section)) return section
  if (isPluginAppRoute(section)) return section
  if (section === 'system-params') {
    const tab = query.get('tab')
    if (tab === 'branding') return 'portal-branding'
    if (tab === 'schedule') return 'schedule-settings'
    if (tab === 'log') return 'log-settings'
    return 'system-params'
  }
  if (section === 'enterprise') return 'system-params'
  if (section === 'portal-branding') return 'portal-branding'
  if (section === 'schedule-settings') return 'schedule-settings'
  if (section === 'log-settings') return 'log-settings'
  if (section === 'system-strategy') {
    const tab = query.get('tab')
    if (tab === 'password') return 'password-policy'
    if (tab === 'methods') return 'login-methods'
    return 'system-strategy'
  }
  if (section === 'password-policy') return 'password-policy'
  if (section === 'login-methods') return 'login-methods'
  if (section === 'auth-apps') return 'auth-apps'
  if (section === 'models' || section === 'models-playground' || section === 'vault') return section
  if (section === 'connectors') return 'connectors'
  if (section === 'integrations') {
    const tab = query.get('tab')
    return tab === 'email' || tab === 'sms' ? tab : 'providers'
  }
  if (!section && location.hash === '#add-provider') return 'models'
  const standalone = currentStandaloneApp()
  if (!section && standalone) return defaultPluginRouteForApp(standalone) as ConsoleRoute
  return 'home'
}

export function routePath(route: ConsoleRoute) {
  if (isPluginAppRoute(route)) {
    const standalone = currentStandaloneApp()
    return standalone
      ? `/admin/?app=${encodeURIComponent(standalone)}&section=${encodeURIComponent(route)}`
      : `/admin/?section=${encodeURIComponent(route)}`
  }
  if (route === 'manager-invitation') return '/admin/?section=invitations&view=invite'
  if (route === 'invitation-history') return '/admin/?section=invitations&view=history'
  if (route === 'join-approvals') return '/admin/?section=invitations&view=approvals'
  if (route === 'send-invitation') return '/admin/?section=invitations&view=send'
  if (isInferenceRoute(route) || isComputeInferenceRoute(route) || isIntelligenceRoute(route)) {
    const standalone = currentStandaloneApp()
    return standalone
      ? `/admin/?app=${encodeURIComponent(standalone)}&section=${encodeURIComponent(route)}`
      : `/admin/?section=${encodeURIComponent(route)}`
  }
  if (isWorkbenchRoute(route)) return '/admin/?section=' + route
  if (route === 'home') return '/admin/'
  if (route === 'system-params' || route === 'enterprise') return '/admin/?section=system-params'
  if (route === 'portal-branding') return '/admin/?section=system-params&tab=branding'
  if (route === 'schedule-settings') return '/admin/?section=system-params&tab=schedule'
  if (route === 'log-settings') return '/admin/?section=system-params&tab=log'
  if (route === 'system-strategy') return '/admin/?section=system-strategy'
  if (route === 'password-policy') return '/admin/?section=system-strategy&tab=password'
  if (route === 'login-methods') return '/admin/?section=system-strategy&tab=methods'
  if (route === 'auth-apps') return '/admin/?section=auth-apps'
  if (route === 'connectors') return '/admin/?section=connectors'
  return '/admin/?section=integrations' + (route === 'providers' ? '' : '&tab=' + route)
}

export function signInPath(switchAccount = false) {
  const route = currentRoute()
  const query = new URLSearchParams(location.search)
  const legacyAddProvider = route === 'models' && !query.get('section') && location.hash === '#add-provider'
  const base = legacyAddProvider ? '/admin/' : routePath(route)
  const target = base + (route === 'models' && location.hash === '#add-provider' ? location.hash : '')
  const deepLink = route === 'inference-deployments'
    ? new URLSearchParams(Array.from(query).filter(([key]) => key === 'upstream' || key === 'deployment')).toString()
    : ''
  return '/auth/login?returnTo=' + encodeURIComponent(target + (deepLink ? '&' + deepLink : '')) + (switchAccount ? '&prompt=select_account' : '')
}

export function useConsoleRoute() {
  const [route, setRoute] = useState(currentRoute)
  useEffect(() => {
    const restore = () => setRoute(currentRoute())
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  const navigate = useCallback((next: ConsoleRoute, event?: MouseEvent<HTMLAnchorElement>) => {
    if (event && (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return
    event?.preventDefault()
    const path = routePath(next)
    if (location.pathname + location.search + location.hash === path) return
    history.pushState(null, '', path)
    setRoute(next)
  }, [])
  return { route, navigate }
}
