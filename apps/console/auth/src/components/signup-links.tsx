import { useEffect, useState } from 'react'
import { useApi } from '../lib/api-context.tsx'
import { useI18n } from '../i18n/i18n.tsx'

/**
 * 「还没有企业账号？申请开通 · 查看申请进度」：只在身份服务的宿主装了开通申请组件时显示（申请人会话接口答 200 或 401）。
 * next 带上当前的登录地址，申请获批以后进度页的「去登录」回到同一个授权请求。两个都是同源的普通链接，
 * 一直带下划线：只靠颜色和旁边的文字区分不够（WCAG 1.4.1）。链接文字不在中间断行（英文的「Check your application」）。
 */
export function SignupLinks() {
  const { t } = useI18n()
  const api = useApi()
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void api.signupAvailable(controller.signal).then(value => {
      if (!controller.signal.aborted) setAvailable(value)
    })
    return () => controller.abort()
  }, [api])
  if (!available) return null
  const next = encodeURIComponent(window.location.pathname + window.location.search)
  return (
    <p className="text-center text-sm text-balance text-muted-foreground" data-testid="identity-signup-links">
      {t('signup.prompt')}
      <a className="ml-1 rounded-sm font-medium whitespace-nowrap text-link underline underline-offset-4 hover:decoration-2" href={`/signup?next=${next}`}>{t('signup.apply')}</a>
      <span aria-hidden="true"> · </span>
      <a className="rounded-sm whitespace-nowrap text-link underline underline-offset-4 hover:decoration-2" href={`/signup/status?next=${next}`}>{t('signup.progress')}</a>
    </p>
  )
}
