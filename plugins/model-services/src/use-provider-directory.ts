import { useEffect, useState } from 'react'
import { message, type Directory, type ModelGatewayApi } from './api.ts'

export function useProviderDirectory(read: ModelGatewayApi['directory'], providerId?: string) {
  const [result, setResult] = useState<{ id: string; data?: Directory; error?: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!providerId) return
    const id = providerId
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function refresh() {
      try {
        const data = await read(id, abort.signal)
        if (abort.signal.aborted) return
        setResult({ id, data })
        if (data.stale) timer = setTimeout(refresh, 30_000)
      } catch (e) {
        if (!abort.signal.aborted) setResult(previous => ({ id, data: previous?.id === id ? previous.data : undefined, error: message(e) }))
      }
    }
    void refresh()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [read, providerId, attempt])
  const current = result?.id === providerId ? result : undefined
  return {
    data: current?.data, error: current?.error, loading: !!providerId && !current,
    retry: () => { setResult(undefined); setAttempt(n => n + 1) },
  }
}
