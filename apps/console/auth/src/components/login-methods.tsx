import { useEffect, useMemo, useState } from 'react'
import type { AuthChannelApi, AuthLoginHostApi, AuthSignInOutcome } from '@jx/platform/contracts'
import { useAuthHost } from '../host.tsx'
import type { SignInOutcome } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { markCompactSso } from '../lib/compact.ts'
import { browserLoginUrl, type AuthorizeEntry } from '../lib/entry.ts'
import { navigation } from '../lib/navigation.ts'
import { SignupLinks } from './signup-links.tsx'

export interface LoginMethodsFormProps {
  entry: AuthorizeEntry
  onAuthenticated: (result: SignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
  returned: boolean
  notice: unknown
}

function useChannelApi(entry: AuthorizeEntry): AuthChannelApi {
  const api = useApi()
  return useMemo<AuthChannelApi>(() => ({
    loginWithPassword: ({ identifier, password }, signal) =>
      api.login({ clientId: entry.clientId, identifier, password }, signal),
    requestCode: ({ identifier, channel, purpose }, signal) =>
      api.requestCode({ clientId: entry.clientId, identifier, channel, purpose }, signal),
    loginWithCode: ({ identifier, channel, challengeId, code }, signal) =>
      api.loginWithCode({ clientId: entry.clientId, identifier, channel, challengeId, code }, signal),
    registerWithCode: ({ email, username, password, challengeId, code }, signal) =>
      api.register({ clientId: entry.clientId, email, username, password, challengeId, code }, signal),
    startWechat: (signal) => api.startWechat(entry.clientId, signal),
    pollWechat: ({ challengeId }, signal) => api.pollWechat({ clientId: entry.clientId, challengeId }, signal),
    listConnectors: (tenant, signal) => api.listConnectors(tenant, signal),
    async beginConnector({ connectorId, tenant }, signal) {
      const input = { connectorId, clientId: entry.clientId, tenant, returnUrl: entry.returnUrl }
      const upstream = await (signal ? api.beginConnector(input, signal) : api.beginConnector(input))
      if (signal?.aborted) throw new DOMException('发起单点登录已取消', 'AbortError')
      markCompactSso(entry.compact)
      navigation.assign(upstream)
    },
    searchEnterprises: (query, signal) => api.searchEnterprises(query, signal),
  }), [api, entry.clientId, entry.returnUrl, entry.compact])
}

export function LoginMethodsForm(props: LoginMethodsFormProps) {
  const host = useAuthHost()
  const api = useApi()
  const channelApi = useChannelApi(props.entry)
  const [surface, setSurface] = useState(() => host.authLogin.current())
  useEffect(() => host.authLogin.subscribe(() => setSurface(host.authLogin.current())), [host.authLogin])

  const browserHref = useMemo(
    () => (props.entry.compact === 'popup' ? browserLoginUrl(props.entry.returnUrl, window.location.origin) : null),
    [props.entry.compact, props.entry.returnUrl],
  )

  if (!surface) return null
  const CardView = surface.CardView
  return (
    <CardView
      entry={props.entry}
      api={api as unknown as AuthLoginHostApi}
      channelApi={channelApi}
      onAuthenticated={(outcome: AuthSignInOutcome) => props.onAuthenticated(outcome as SignInOutcome)}
      onNotice={props.onNotice}
      onClearNotice={props.onClearNotice}
      returned={props.returned}
      notice={props.notice}
      browserLoginUrl={browserHref}
      footerExtra={<SignupLinks />}
    />
  )
}
