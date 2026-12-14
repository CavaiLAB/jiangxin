import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AuthSetupApi } from '@jx/platform/contracts'
import { useAuthHost } from '../host.tsx'
import { useApi } from '../lib/api-context.tsx'
import { loginPageUrl, parseAuthorizeEntry, type LoginPageUrl } from '../lib/entry.ts'
import { navigation } from '../lib/navigation.ts'

export function FirstRunPage() {
  const host = useAuthHost()
  const api = useApi()
  const entry = useMemo(() => parseAuthorizeEntry(window.location.search, window.location.origin), [])
  const [surface, setSurface] = useState(() => host.authSetup.current())
  useEffect(() => host.authSetup.subscribe(() => setSurface(host.authSetup.current())), [host.authSetup])

  const setupApi = useMemo<AuthSetupApi>(() => ({
    readStatus: async signal => (api.readSetupStatus ? api.readSetupStatus(signal) : { state: await api.firstRun(signal) }),
    probeConnection: api.probeSetupConnection ? (input, signal) => api.probeSetupConnection!(input, signal) : undefined,
    browseDirectories: api.browseSetupDirectories ? (input, signal) => api.browseSetupDirectories!(input, signal) : undefined,
    initialize: (input, signal) => api.createFirstOperator(input, signal),
  }), [api])

  const redirectUrl = useMemo(() => (entry ? loginPageUrl(entry.returnUrl) : null), [entry])
  const handleNavigate = useCallback((url: string) => {
    navigation.replace(url as LoginPageUrl)
  }, [])

  if (!surface) return null
  const SetupView = surface.View
  return (
    <SetupView
      api={setupApi}
      loginRedirectUrl={redirectUrl}
      onNavigateLogin={handleNavigate}
    />
  )
}
