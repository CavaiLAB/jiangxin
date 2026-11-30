import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, RotateCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

type QrState =
  | { phase: 'loading' | 'expired' }
  | { phase: 'ready'; bitmap: ImageBitmap }
  | { phase: 'error'; cause: unknown }

export function WechatMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="jx-wechat-mark">
      <path
        fill="currentColor"
        d="M9.6 3C4.7 3 1 6.2 1 10.1c0 2.2 1.2 4.2 3.3 5.6l-.8 2.7 3.2-1.7c.8.2 1.6.4 2.5.4-.5-.9-.8-1.9-.8-3 0-3.8 3.7-6.9 8.2-6.9.4 0 .9.1 1.3.1C16.7 4.8 13.5 3 9.6 3ZM23 14.1c0-3.1-2.9-5.5-6.6-5.5s-6.6 2.4-6.6 5.5 2.9 5.6 6.6 5.6c.7 0 1.4-.1 2.1-.3l2.6 1.4-.6-2.3c1.6-1.1 2.5-2.7 2.5-4.4Z"
      />
      <g fill="white">
        <circle cx="6.8" cy="8.4" r="1" />
        <circle cx="12.3" cy="8.4" r="1" />
        <circle cx="14.1" cy="12.9" r=".8" />
        <circle cx="18.7" cy="12.9" r=".8" />
      </g>
    </svg>
  )
}

export function WechatLogin({
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  onBack,
  onAuthenticated,
}: Pick<AuthChannelViewProps, 't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'onBack' | 'onAuthenticated'>) {
  const [state, setState] = useState<QrState>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    setDocumentTitle('wechat.title')
  }, [setDocumentTitle])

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
      const info = inspectError(cause)
      setState(info.isApiError && info.status === 410 ? { phase: 'expired' } : { phase: 'error', cause })
    }
    const start = async () => {
      const qr = await api.startWechat(signal)
      if (signal.aborted) return
      const decoded = await createImageBitmap(qr.image)
      if (signal.aborted) {
        decoded.close()
        return
      }
      bitmap = decoded
      if (!bitmap.width || !bitmap.height || bitmap.width > 2048 || bitmap.height > 2048) {
        throw new Error('无效的小程序码尺寸')
      }
      setState({ phase: 'ready', bitmap })
      // 到期时终止在途查询，即使网络暂时断开也能重新取码。
      expiryTimer = window.setTimeout(() => {
        controller.abort()
        window.clearTimeout(pollTimer)
        setState({ phase: 'expired' })
      }, qr.expiresIn * 1000)
      const poll = async () => {
        const status = await api.pollWechat({ challengeId: qr.id }, signal)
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
  }, [api, attempt, inspectError, onAuthenticated])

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
      <h1 ref={headingRef} id="wechat-title" tabIndex={-1} className="jx-view-heading">
        {t('wechat.title')}
      </h1>
      {state.phase === 'loading' && (
        <p role="status" className="jx-busy-line">
          <Spinner className="jx-busy-spinner" />
          {t('wechat.loading')}
        </p>
      )}
      {state.phase === 'ready' && (
        <>
          <p className="jx-muted-copy">{t('wechat.instructions')}</p>
          <div className="jx-qr">
            <canvas role="img" ref={canvas} aria-label={t('wechat.image')} />
          </div>
        </>
      )}
      {state.phase === 'error' && (
        <Notice tone="danger" role="alert">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>{describeError(state.cause)}</NoticeDescription>
        </Notice>
      )}
      {state.phase === 'expired' && <p role="status">{t('wechat.expired')}</p>}
      {(state.phase === 'expired' || state.phase === 'error') && (
        <Button variant="primary" className="jx-auth-submit" onClick={() => setAttempt((n) => n + 1)} icon={<RotateCw size={16} aria-hidden="true" />}>
          {t('wechat.refresh')}
        </Button>
      )}
    </section>
  )
}
