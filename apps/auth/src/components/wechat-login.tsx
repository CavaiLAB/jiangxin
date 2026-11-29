import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCw } from 'lucide-react'
import { Button } from '@jx/ui-kit/standalone'
import { useI18n, useDocumentTitle } from '../i18n/i18n.tsx'
import { useApi } from '../lib/api-context.tsx'
import { IdentityApiError, type SignInOutcome } from '../lib/api.ts'
import { describeError } from '../lib/errors.ts'
import { ViewHeading } from './auth-layout.tsx'
import { BusyLine, ErrorAlert } from './feedback.tsx'

type QrState =
  | { phase: 'loading' | 'expired' }
  | { phase: 'ready'; bitmap: ImageBitmap }
  | { phase: 'error'; cause: unknown }

export function WechatLogin({
  clientId,
  onBack,
  onAuthenticated,
}: {
  clientId: string
  onBack: () => void
  onAuthenticated: (result: SignInOutcome) => void
}) {
  const { t } = useI18n()
  const api = useApi()
  const [state, setState] = useState<QrState>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  useDocumentTitle('wechat.title')
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let pollTimer: number
    let expiryTimer: number
    let bitmap: ImageBitmap | undefined
    setState({ phase: 'loading' })
    const fail = (cause: unknown) => {
      if (signal.aborted) return
      window.clearTimeout(expiryTimer)
      setState(
        cause instanceof IdentityApiError && cause.status === 410 ? { phase: 'expired' } : { phase: 'error', cause }
      )
    }
    const start = async () => {
      const qr = await api.startWechat(clientId, signal)
      if (signal.aborted) return
      const decoded = await createImageBitmap(qr.image)
      if (signal.aborted) {
        decoded.close()
        return
      }
      bitmap = decoded
      if (!bitmap.width || !bitmap.height || bitmap.width > 2048 || bitmap.height > 2048)
        throw new Error('无效的小程序码尺寸')
      setState({ phase: 'ready', bitmap })
      // 到期时终止在途查询，即使网络暂时断开也能重新取码。
      expiryTimer = window.setTimeout(() => {
        controller.abort()
        window.clearTimeout(pollTimer)
        setState({ phase: 'expired' })
      }, qr.expiresIn * 1000)
      const poll = async () => {
        const status = await api.pollWechat({ clientId, challengeId: qr.id }, signal)
        if (signal.aborted) return
        if (status.kind === 'pending') schedulePoll()
        else {
          window.clearTimeout(expiryTimer)
          if (status.kind === 'expired') setState({ phase: 'expired' })
          else onAuthenticated(status)
        }
      }
      const schedulePoll = () => {
        pollTimer = window.setTimeout(() => void poll().catch(fail), 1500)
      }
      schedulePoll()
    }
    // StrictMode 的首次挂载检查不会额外申请一张码。
    const startTimer = window.setTimeout(() => void start().catch(fail), 0)
    return () => {
      controller.abort()
      window.clearTimeout(startTimer)
      window.clearTimeout(pollTimer)
      window.clearTimeout(expiryTimer)
      bitmap?.close()
    }
  }, [api, attempt, clientId, onAuthenticated])
  useEffect(() => {
    if (state.phase !== 'ready') return
    const node = canvas.current
    if (!node) return
    node.width = state.bitmap.width
    node.height = state.bitmap.height
    node.getContext('2d')?.drawImage(state.bitmap, 0, 0)
  }, [state])
  return (
    <section className="jx-step" aria-labelledby="wechat-title">
      <button type="button" className="jx-back" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        {t('select.back')}
      </button>
      <ViewHeading id="wechat-title">{t('wechat.title')}</ViewHeading>
      {state.phase === 'loading' && <BusyLine message={t('wechat.loading')} />}
      {state.phase === 'ready' && (
        <>
          <p className="text-muted-foreground">{t('wechat.instructions')}</p>
          <div className="jx-qr">
            <canvas role="img" ref={canvas} aria-label={t('wechat.image')} />
          </div>
        </>
      )}
      {state.phase === 'error' && <ErrorAlert message={describeError(state.cause, t)} />}
      {state.phase === 'expired' && <p role="status">{t('wechat.expired')}</p>}
      {(state.phase === 'expired' || state.phase === 'error') && (
        <Button size="lg" onClick={() => setAttempt((n) => n + 1)}>
          <RotateCw aria-hidden="true" />
          {t('wechat.refresh')}
        </Button>
      )}
    </section>
  )
}
