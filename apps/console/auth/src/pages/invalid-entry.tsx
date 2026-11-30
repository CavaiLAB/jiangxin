import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'

/**
 * 入口无效：没有授权请求、授权请求不合法，或者路径不是三个落点之一。不渲染任何表单，也不提供跳转：
 * 页面没有可信的去处，只请人回到应用重新登录。
 */
export function InvalidEntry() {
  const { t } = useI18n()
  useDocumentTitle('invalid.title')
  return (
    <AuthLayout>
      <section aria-labelledby="invalid-heading" className="flex flex-col gap-2" data-testid="identity-invalid-entry">
        <ViewHeading id="invalid-heading" focusOnMount={false}>{t('invalid.heading')}</ViewHeading>
        <p className="text-sm text-muted-foreground">{t('invalid.description')}</p>
      </section>
    </AuthLayout>
  )
}
