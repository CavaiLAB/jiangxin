import { isRequestAborted } from '@jx/platform/contracts'
import { useCallback, useEffect, useState } from 'react'
import { message, type Directory, type ModelGatewayApi } from './api.ts'

export function useProviderDirectory(
  read: ModelGatewayApi['directory'],
  providerId?: string,
  refreshRemote?: ModelGatewayApi['refreshProviderCatalog'],
) {
  const [result, setResult] = useState<{ id: string; data?: Directory; error?: string }>()
  const [attempt, setAttempt] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    if (!providerId) return
    const id = providerId
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function load() {
      try {
        const data = await read(id, abort.signal)
        if (abort.signal.aborted) return
        setResult({ id, data })
        if (data.stale) timer = setTimeout(load, 30_000)
      } catch (e) {
        if (!isRequestAborted(e, abort.signal)) {
          setResult(previous => ({ id, data: previous?.id === id ? previous.data : undefined, error: message(e) }))
        }
      }
    }
    void load()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [read, providerId, attempt])

  const forceRefresh = useCallback(async () => {
    if (!providerId) return
    setRefreshing(true)
    try {
      if (refreshRemote) await refreshRemote()
      const data = await read(providerId, undefined, true)
      setResult({ id: providerId, data })
    } catch (e) {
      setResult(previous => ({
        id: providerId,
        data: previous?.id === providerId ? previous.data : undefined,
        error: message(e),
      }))
    } finally {
      setRefreshing(false)
    }
  }, [providerId, read, refreshRemote])

  const current = result?.id === providerId ? result : undefined
  return {
    data: current?.data,
    error: current?.error,
    loading: !!providerId && !current,
    refreshing,
    retry: () => { setResult(undefined); setAttempt(n => n + 1) },
    forceRefresh,
  }
}
