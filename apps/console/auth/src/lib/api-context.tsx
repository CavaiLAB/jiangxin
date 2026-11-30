import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { createIdentityApi, type IdentityApi } from './api.ts'

const ApiContext = createContext<IdentityApi | null>(null)

/** 页面用的账号接口；单测注入替身。 */
export function ApiProvider({ api, children }: { api?: IdentityApi; children: ReactNode }) {
  const value = useMemo(() => api ?? createIdentityApi(), [api])
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>
}

export function useApi(): IdentityApi {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi 要在 ApiProvider 里用')
  return api
}
