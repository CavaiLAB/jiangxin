import type { AuthTermsLinks } from '@jx/platform/contracts'
import { useI18n } from './i18n.tsx'

export const DEFAULT_TERMS: AuthTermsLinks = {
  serviceUrl: 'https://legal.deepsingularity.cn/legal/user-privacy-policy.html',
  privacyUrl: 'https://legal.deepsingularity.cn/legal/privacy-policy.html',
}

export function hasTerms<T extends AuthTermsLinks>(terms: T): boolean {
  return terms.serviceUrl !== null || terms.privacyUrl !== null
}

export function resolveTerms<T extends AuthTermsLinks>(terms: T | null | undefined): T {
  return (terms && hasTerms(terms) ? terms : DEFAULT_TERMS) as T
}

export function TermsLinksText({ terms, linkClassName }: { terms: AuthTermsLinks; linkClassName: string }) {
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
