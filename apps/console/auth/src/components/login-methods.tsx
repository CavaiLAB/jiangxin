import { useMemo } from 'react'
import type { AuthChannelApi } from '@jx/platform/contracts'
import { useAuthHost } from '../host.tsx'
import { useApi } from '../lib/api-context.tsx'
import { markCompactSso } from '../lib/compact.ts'
import type { AuthorizeEntry } from '../lib/entry.ts'
import { navigation } from '../lib/navigation.ts'
import type { LoginCardProps } from './login-card.tsx'

/**
 * 认证流程内核授予渠道插件的接口：绑定 clientId、returnUrl 与上游地址校验，渠道插件不接触 returnUrl 或 window.location。
 * 发起单点登录时，发起方取消了（组件卸载、页面换了视图）就不跳：请求在途时取消由 fetch 拒绝；已经返回、还没跳时
 * 在跳之前再看一次。跳之前记下用不用紧凑排版，单点登录的落点地址里没有授权请求，靠它接着用同一种排版。
 */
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

export function LoginMethodsForm(props: Omit<LoginCardProps, 'channelApi'>) {
  const host = useAuthHost()
  const channelApi = useChannelApi(props.entry)
  const Card = host.ctx['jx.auth.login-card'].View
  return <Card {...props} channelApi={channelApi} />
}
