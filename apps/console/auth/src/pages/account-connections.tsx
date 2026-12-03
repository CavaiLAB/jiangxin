import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { useAuthHost } from '../host.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { useApi } from '../lib/api-context.tsx'
import { IdentityApiError } from '../lib/api.ts'
import { parseFlowId } from '../lib/entry.ts'
import { navigation } from '../lib/navigation.ts'
import { InvalidEntry } from './invalid-entry.tsx'

function errorInfo(error: unknown) {
  return error instanceof IdentityApiError ? { status: error.status, code: error.code } : { code: null }
}
export function AccountConnectionsPage() {
  const api = useApi()
  const host = useAuthHost()
  const { locale, t } = useI18n()
  useDocumentTitle('connections.title')
  const query = new URLSearchParams(location.search)
  const flow = parseFlowId(location.search)
  if (query.has('flow') && (!flow || flow.length > 64)) return <InvalidEntry />
  const Panel = host.ctx['jx.accountConnectionsView']
  return <AuthLayout width="wide">
    <section className="jx-stack-lg" aria-labelledby="connections-heading">
      <ViewHeading id="connections-heading">{t('connections.title')}</ViewHeading>
      <Panel api={api} locale={locale} flow={flow} errorInfo={errorInfo} insufficientScope={query.get('reason') === 'insufficient_scope'}
        begin={async (id, view, signal) => {
          const url = await api.beginConnection(id, view, signal)
          if (!signal.aborted) navigation.assign(url)
        }} />
    </section>
  </AuthLayout>
}
