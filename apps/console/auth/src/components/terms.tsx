import { useI18n } from '../i18n/i18n.tsx'
import type { TermsLinks } from '../lib/api.ts'
import type { LinkUrl } from '../lib/entry.ts'

/** 后台未配置协议链接时的产品默认兜底地址。 */
export const DEFAULT_TERMS: TermsLinks = {
  serviceUrl: 'https://legal.deepsingularity.cn/legal/user-privacy-policy.html' as LinkUrl,
  privacyUrl: 'https://legal.deepsingularity.cn/legal/privacy-policy.html' as LinkUrl,
}

/** 管理员配了协议没有。 */
export function hasTerms(terms: TermsLinks): boolean {
  return terms.serviceUrl !== null || terms.privacyUrl !== null
}

/** 优先使用后台配置的协议链接；后台未配置时回落到默认服务条款与隐私政策。 */
export function resolveTerms(terms: TermsLinks | null | undefined): TermsLinks {
  return terms && hasTerms(terms) ? terms : DEFAULT_TERMS
}

/** 协议的两个链接（只配了一个就只有那一个）：在新窗口打开，不离开登录页；客户端的登录窗口把它交给系统浏览器。 */
export function TermsLinksText({ terms, linkClassName }: { terms: TermsLinks; linkClassName: string }) {
  const { t } = useI18n()
  const service = terms.serviceUrl && (
    <a className={linkClassName} href={terms.serviceUrl} target="_blank" rel="noopener noreferrer">{t('terms.service')}</a>
  )
  const privacy = terms.privacyUrl && (
    <a className={linkClassName} href={terms.privacyUrl} target="_blank" rel="noopener noreferrer">{t('terms.privacy')}</a>
  )
  return (
    <>
      {service}
      {service && privacy && <> {t('terms.and')} </>}
      {privacy}
    </>
  )
}

/** 网页登录页卡片底部的一行：登录即表示已阅读并同意……。链接一直带下划线，不只靠颜色和旁边的字区分。 */
export function TermsNotice({ terms }: { terms: TermsLinks }) {
  const { t } = useI18n()
  return (
    <p className="jx-terms">
      {t('terms.lead')} <TermsLinksText terms={terms} linkClassName="jx-inline-link" />
    </p>
  )
}
