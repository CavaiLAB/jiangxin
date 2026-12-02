import { useI18n } from '../i18n/i18n.tsx'
import type { TermsLinks } from '../lib/api.ts'

/** 管理员配了协议没有：两个链接都没配时登录页不显示协议。 */
export function hasTerms(terms: TermsLinks): boolean {
  return terms.serviceUrl !== null || terms.privacyUrl !== null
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
