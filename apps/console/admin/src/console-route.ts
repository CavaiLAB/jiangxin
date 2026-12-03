import { useEffect, useState, type MouseEvent } from 'react'

export type IntegrationTab = 'providers' | 'sms' | 'email'
export type ConsoleRoute = 'models' | 'connectors' | IntegrationTab | 'login-methods'

export function currentRoute(): ConsoleRoute {
  const query = new URLSearchParams(location.search)
  const section = query.get('section')
  if (section === 'login-methods') return 'login-methods'
  if (section === 'connectors') return 'connectors'
  if (section !== 'integrations') return 'models'
  const tab = query.get('tab')
  return tab === 'email' || tab === 'sms' ? tab : 'providers'
}

export function routePath(route: ConsoleRoute) {
  if (route === 'models') return '/admin/'
  if (route === 'login-methods') return '/admin/?section=login-methods'
  if (route === 'connectors') return '/admin/?section=connectors'
  return '/admin/?section=integrations' + (route === 'providers' ? '' : '&tab=' + route)
}

export function signInPath(switchAccount = false) {
  const route = currentRoute()
  const target = routePath(route) + (route === 'models' && location.hash === '#add-provider' ? location.hash : '')
  return '/auth/login?returnTo=' + encodeURIComponent(target) + (switchAccount ? '&prompt=select_account' : '')
}

export function useConsoleRoute() {
  const [route, setRoute] = useState(currentRoute)
  useEffect(() => {
    const restore = () => setRoute(currentRoute())
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  function navigate(next: ConsoleRoute, event?: MouseEvent<HTMLAnchorElement>) {
    if (event && (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return
    event?.preventDefault()
    const path = routePath(next)
    if (location.pathname + location.search + location.hash === path) return
    history.pushState(null, '', path)
    setRoute(next)
  }
  return { route, navigate }
}
