import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowLeft, Check, CircleAlert, RefreshCw, RotateCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthCompactProps } from '@jx/platform/contracts'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

/**
 * 扫码的几个阶段。ready 与 scanned 带着解码好的小程序码；scanned 是「已经扫了、等手机上确认」，身份服务加上这个
 * 状态以后才会出现。expired 记着这张码原来的有效期（秒），取码时就过期的没有。
 */
type QrState =
  | { phase: 'loading' }
  | { phase: 'expired'; lifetime: number | null }
  | { phase: 'ready' | 'scanned'; bitmap: ImageBitmap; lifetime: number }
  | { phase: 'error'; cause: unknown }

type QrProps = Pick<AuthChannelViewProps, 'inspectError' | 'api' | 'onAuthenticated'>

/**
 * 取码、轮询、到期：网页登录页和紧凑排版的扫码页共用。到期时终止在途查询，即使网络暂时断开也能重新取码；
 * StrictMode 的首次挂载检查不会额外申请一张码。
 */
function useWechatQr({ inspectError, api, onAuthenticated }: QrProps): { state: QrState; canvas: RefObject<HTMLCanvasElement>; refresh: () => void } {
  const [state, setState] = useState<QrState>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)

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
      setState(info.isApiError && info.status === 410 ? { phase: 'expired', lifetime: null } : { phase: 'error', cause })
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
      const ready = bitmap
      setState({ phase: 'ready', bitmap: ready, lifetime: qr.expiresIn })
      expiryTimer = window.setTimeout(() => {
        controller.abort()
        window.clearTimeout(pollTimer)
        setState({ phase: 'expired', lifetime: qr.expiresIn })
      }, qr.expiresIn * 1000)
      const poll = async () => {
        const status = await api.pollWechat({ challengeId: qr.id }, signal)
        if (signal.aborted) return
        if (status.kind === 'pending') schedulePoll()
        else if (status.kind === 'scanned') {
          setState({ phase: 'scanned', bitmap: ready, lifetime: qr.expiresIn })
          schedulePoll()
        } else {
          window.clearTimeout(expiryTimer)
          if (status.kind === 'expired') setState({ phase: 'expired', lifetime: qr.expiresIn })
          else onAuthenticated(status)
        }
      }
      const schedulePoll = () => {
        pollTimer = window.setTimeout(() => void poll().catch(fail), 1500)
      }
      schedulePoll()
    }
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
    if (state.phase !== 'ready' && state.phase !== 'scanned') return
    const node = canvas.current
    if (!node) return
    node.width = state.bitmap.width
    node.height = state.bitmap.height
    node.getContext('2d')?.drawImage(state.bitmap, 0, 0)
  }, [state])

  return { state, canvas, refresh: () => setAttempt((n) => n + 1) }
}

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

/** 紧凑排版「其他登录方式」一排里的扫码图标。 */
export function ScanMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2" />
      <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2" />
      <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2" />
      <path d="M14 14h3v3h-3zM20.5 14v2M17 20.5h3.5V19" />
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
  const { state, canvas, refresh } = useWechatQr({ inspectError, api, onAuthenticated })
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    setDocumentTitle('wechat.title')
  }, [setDocumentTitle])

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
      {(state.phase === 'ready' || state.phase === 'scanned') && (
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
        <Button variant="primary" className="jx-auth-submit" onClick={refresh} icon={<RotateCw size={16} aria-hidden="true" />}>
          {t('wechat.refresh')}
        </Button>
      )}
    </section>
  )
}

/**
 * 紧凑排版的扫码页：品牌行、标题与提示、扫码框（四角描边、一道扫描线）、「其他登录方式」一排、协议一行。
 * 扫码框里的几种状态：取码中转圈；已扫等手机上确认；过期与出错可以刷新。码的取得与轮询和网页登录页是同一套。
 */
export function WechatScan({
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  notice,
  onAuthenticated,
  compact,
}: Pick<AuthChannelViewProps, 't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'notice' | 'onAuthenticated'> & {
  compact: AuthCompactProps
}) {
  const { state, canvas, refresh } = useWechatQr({ inspectError, api, onAuthenticated })
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    setDocumentTitle('compact.wechat.title')
  }, [setDocumentTitle])

  const minutes = state.phase === 'expired' && state.lifetime ? Math.max(1, Math.round(state.lifetime / 60)) : null
  const live = state.phase === 'ready' || state.phase === 'scanned'
  return (
    <section className="jx-cc-view" aria-labelledby="compact-wechat-title">
      {compact.brand}
      <h1 ref={headingRef} id="compact-wechat-title" tabIndex={-1} className="jx-cc-title">
        {t('compact.wechat.title')}
      </h1>
      <p className="jx-cc-hint">{t('compact.wechat.hint')}</p>
      {notice ? (
        <Notice tone="danger" role="alert" className="jx-cc-notice">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>{describeError(notice)}</NoticeDescription>
        </Notice>
      ) : null}
      <div className="jx-cc-qrbox" data-phase={state.phase}>
        {compact.lastUsed && (state.phase === 'loading' || state.phase === 'ready') && <span className="jx-cc-badge">{t('compact.lastUsed')}</span>}
        <canvas
          ref={canvas}
          role={live ? 'img' : undefined}
          aria-label={live ? t('wechat.image') : undefined}
          aria-hidden={live ? undefined : true}
          className="jx-cc-qr"
        />
        {state.phase === 'ready' && <i className="jx-cc-scanline" aria-hidden="true" />}
        <i className="jx-cc-crn jx-cc-crn-tl" aria-hidden="true" />
        <i className="jx-cc-crn jx-cc-crn-tr" aria-hidden="true" />
        <i className="jx-cc-crn jx-cc-crn-bl" aria-hidden="true" />
        <i className="jx-cc-crn jx-cc-crn-br" aria-hidden="true" />
        {state.phase === 'loading' && (
          <div className="jx-cc-qr-over" role="status">
            <Spinner className="jx-busy-spinner" />
            <small>{t('wechat.loading')}</small>
          </div>
        )}
        {state.phase === 'scanned' && (
          <div className="jx-cc-qr-over" role="status">
            <span className="jx-cc-okc" aria-hidden="true"><Check /></span>
            <b>{t('compact.wechat.scanned')}</b>
            <small>{t('compact.wechat.confirmOnPhone')}</small>
            <button type="button" className="jx-cc-qr-link" onClick={refresh}>{t('compact.wechat.rescan')}</button>
          </div>
        )}
        {state.phase === 'expired' && (
          <div className="jx-cc-qr-over jx-cc-qr-over-dim" role="status">
            <b>{t('compact.wechat.expired')}</b>
            {minutes !== null && <small>{t('compact.wechat.lifetime', { n: minutes })}</small>}
            <button type="button" className="jx-cc-refresh" onClick={refresh}>
              <RefreshCw aria-hidden="true" />
              {t('compact.wechat.refresh')}
            </button>
          </div>
        )}
        {state.phase === 'error' && (
          <div className="jx-cc-qr-over jx-cc-qr-over-dim" role="alert">
            <b>{t('compact.wechat.failed')}</b>
            <small>{describeError(state.cause)}</small>
            <button type="button" className="jx-cc-refresh" onClick={refresh}>
              <RefreshCw aria-hidden="true" />
              {t('compact.wechat.refresh')}
            </button>
          </div>
        )}
      </div>
      {compact.otherMethods({ size: 'large' })}
      {compact.terms}
    </section>
  )
}
