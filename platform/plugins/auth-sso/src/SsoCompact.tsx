import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, CircleAlert, Info, Search } from 'lucide-react'
import { Button, SegmentedTabs } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthCompactProps, AuthConnector, AuthEnterprise } from '@jx/platform/contracts'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

type Tab = 'domain' | 'search'
type Problem = 'none' | 'failed' | null

/** 企业名称里和关键词一样的部分（不分大小写）标出来。转小写会改变长度的名字（比如带土耳其语的 İ）位置对不上，不标。 */
function highlight(name: string, query: string): ReactNode {
  const needle = query.trim().toLowerCase()
  const haystack = name.toLowerCase()
  if (needle === '' || haystack.length !== name.length) return name
  const parts: ReactNode[] = []
  let from = 0
  let at = haystack.indexOf(needle)
  while (at !== -1) {
    if (at > from) parts.push(name.slice(from, at))
    parts.push(<mark key={at}>{name.slice(at, at + needle.length)}</mark>)
    from = at + needle.length
    at = haystack.indexOf(needle, from)
  }
  if (from < name.length) parts.push(name.slice(from))
  return parts
}

/** 关键词去掉首尾空白以后 2 到 64 个字（按字符算，中文一个字算一个），和身份服务的搜索接口一致。 */
const MIN_QUERY = 2
const MAX_QUERY = 64

/**
 * 紧凑排版的企业 SSO：「企业域名登录」与「搜索企业域名」两个页签，搜索没开时只有企业域名。
 *
 *   - 企业域名就是租户代码，后缀只用于显示。管理员配了默认企业域名时预填，并说明可以改成别的企业；
 *   - 搜索：输入企业名称（至少两个字）停顿 300ms 再搜，列出企业名与企业域名、关键词高亮，选中一个再前往；
 *   - 「前往企业登录页面」照网页登录页的单点登录：按企业域名列连接器，只有一个就直接去，多个让人选，一个没有就说明；
 *     发起跳转交给认证流程内核，组件卸载时取消，内核不再跳。
 */
export function SsoCompact({
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  notice,
  compact,
}: Pick<AuthChannelViewProps, 't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'notice'> & {
  compact: AuthCompactProps
}) {
  const id = useId()
  const { sso } = compact
  const [tab, setTab] = useState<Tab>('domain')
  const [domain, setDomain] = useState(sso.defaultDomain ?? '')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly AuthEnterprise[] | null>(null)
  const [searching, setSearching] = useState<'idle' | 'busy' | 'failed'>('idle')
  const [searchError, setSearchError] = useState<unknown>(null)
  const [picked, setPicked] = useState<AuthEnterprise | null>(null)
  const [choices, setChoices] = useState<{ tenant: string; connectors: readonly AuthConnector[] } | null>(null)
  const [starting, setStarting] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem>(null)
  const beginning = useRef<AbortController | null>(null)
  const searchable = sso.searchEnabled

  useEffect(() => () => beginning.current?.abort(), [])

  useEffect(() => {
    setDocumentTitle('compact.sso.title')
  }, [setDocumentTitle])

  useEffect(() => {
    if (tab !== 'search') return
    const text = query.trim()
    // 列表没了，选中的企业也作废：看不见的企业不能拿去前往。
    if (Array.from(text).length < MIN_QUERY) {
      setResults(null)
      setPicked(null)
      setSearching('idle')
      return
    }
    const controller = new AbortController()
    setSearching('busy')
    setSearchError(null)
    const timer = window.setTimeout(() => {
      api.searchEnterprises(text, controller.signal).then(items => {
        if (controller.signal.aborted) return
        setResults(items)
        setSearching('idle')
        setPicked(current => (current && items.some(item => item.domain === current.domain) ? current : null))
      }, (error: unknown) => {
        if (controller.signal.aborted || inspectError(error).isAbort) return
        setResults(null)
        setPicked(null)
        setSearchError(error)
        setSearching('failed')
      })
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [api, inspectError, query, tab])

  const tenant = tab === 'domain' ? domain.trim() : picked?.domain ?? ''

  const reset = () => {
    beginning.current?.abort()
    beginning.current = null
    setStarting(null)
    setChoices(null)
    setProblem(null)
  }

  const begin = async (connector: AuthConnector, code: string, controller: AbortController) => {
    setStarting(connector.id)
    await api.beginConnector({ connectorId: connector.id, tenant: code }, controller.signal)
  }

  const go = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    if (tenant === '' || !compact.accepted || starting !== null) return
    reset()
    const controller = new AbortController()
    beginning.current = controller
    const code = tenant
    setStarting('lookup')
    try {
      const connectors = await api.listConnectors(code, controller.signal)
      if (controller.signal.aborted) return
      const only = connectors[0]
      if (connectors.length === 1 && only) return await begin(only, code, controller)
      setStarting(null)
      if (connectors.length === 0) setProblem('none')
      else setChoices({ tenant: code, connectors })
    } catch (error) {
      if (controller.signal.aborted) return
      if (!inspectError(error).isAbort) setProblem('failed')
      setStarting(null)
    }
  }

  const choose = async (connector: AuthConnector) => {
    if (!choices || starting !== null || !compact.accepted) return
    const controller = new AbortController()
    beginning.current = controller
    setProblem(null)
    try {
      await begin(connector, choices.tenant, controller)
    } catch (error) {
      if (controller.signal.aborted) return
      if (!inspectError(error).isAbort) setProblem('failed')
      setStarting(null)
    }
  }

  const switchTab = (next: Tab) => {
    reset()
    setTab(next)
  }

  const message = problem === 'none' ? t('compact.sso.none') : problem === 'failed' ? t('compact.sso.failed') : notice ? describeError(notice) : null
  const panelId = `${id}-panel`
  const suffixId = `${id}-suffix`
  const tabs = searchable && (
    <SegmentedTabs
      label={t('compact.sso.tabs')}
      className="jx-cc-tabs"
      value={tab}
      onChange={switchTab}
      items={[
        { value: 'domain', label: t('compact.sso.tabDomain'), id: `${id}-tab-domain`, panelId },
        { value: 'search', label: t('compact.sso.tabSearch'), id: `${id}-tab-search`, panelId },
      ]}
    />
  )

  const body = tab === 'domain' ? (
    <>
      <label className="jx-cc-field jx-cc-field-first">
        <input
          name="tenant"
          autoComplete="organization"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="jx-cc-mono"
          value={domain}
          placeholder={t('compact.sso.domainPlaceholder')}
          aria-label={t('compact.sso.domain')}
          aria-describedby={sso.domainSuffix ? suffixId : undefined}
          onChange={event => {
            setDomain(event.currentTarget.value)
            setChoices(null)
            setProblem(null)
          }}
        />
        {sso.domainSuffix && <span id={suffixId} className="jx-cc-suffix">.{sso.domainSuffix.replace(/^\./, '')}</span>}
      </label>
      {sso.defaultDomain !== null && domain.trim() === sso.defaultDomain && (
        <p className="jx-cc-tip">
          <Info aria-hidden="true" />
          {t('compact.sso.prefilled')}
        </p>
      )}
    </>
  ) : (
    <>
      <label className="jx-cc-field jx-cc-field-first">
        <Search aria-hidden="true" className="jx-cc-field-icon" />
        <input
          type="search"
          name="enterprise"
          autoComplete="off"
          maxLength={MAX_QUERY}
          value={query}
          placeholder={t('compact.sso.searchPlaceholder')}
          aria-label={t('compact.sso.searchLabel')}
          onChange={event => {
            setQuery(event.currentTarget.value)
            setChoices(null)
            setProblem(null)
          }}
        />
      </label>
      {results && results.length > 0 && (
        <ul className="jx-cc-results" aria-label={t('compact.sso.results')}>
          {results.map(item => {
            const on = picked?.domain === item.domain
            return (
              <li key={item.domain}>
                <button type="button" className="jx-cc-result" aria-pressed={on} onClick={() => {
                  setPicked(item)
                  setChoices(null)
                  setProblem(null)
                }}>
                  <span className="jx-cc-avatar" aria-hidden="true">{Array.from(item.name)[0]}</span>
                  <span className="jx-cc-result-text">
                    <b>{highlight(item.name, query)}</b>
                    <small>{item.domain}{sso.domainSuffix ? `.${sso.domainSuffix.replace(/^\./, '')}` : ''}</small>
                  </span>
                  {on && <Check aria-hidden="true" className="jx-cc-result-check" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p role="status" className={searching === 'busy' || (results !== null && results.length === 0) || searching === 'failed' ? 'jx-cc-tip' : 'jx-sr-only'}>
        {searching === 'busy'
          ? t('compact.sso.searching')
          : searching === 'failed'
            ? (inspectError(searchError).status === 429 ? describeError(searchError) : t('compact.sso.searchFailed'))
            : results !== null && results.length === 0 ? t('compact.sso.noResults') : ''}
      </p>
    </>
  )

  return (
    <section className="jx-cc-view">
      {compact.header(t('compact.sso.title'))}
      {tabs}
      <form onSubmit={event => void go(event)} noValidate className="jx-cc-form" {...(searchable ? { role: 'tabpanel', id: panelId, 'aria-labelledby': `${id}-tab-${tab}` } : {})}>
        {body}
        {choices && (
          <div className="jx-cc-choices" role="group" aria-label={t('compact.sso.choose')}>
            <p className="jx-cc-tip">{t('compact.sso.choose')}</p>
            {choices.connectors.map(connector => (
              <Button key={connector.id} variant="outline" className="jx-cc-choice" disabled={starting !== null || !compact.accepted} onClick={() => void choose(connector)}>
                {starting === connector.id && <Spinner />}
                {connector.displayName}
              </Button>
            ))}
          </div>
        )}
        {message && (
          <Notice tone="danger" role="alert" className="jx-cc-notice">
            <CircleAlert aria-hidden="true" />
            <NoticeDescription>{message}</NoticeDescription>
          </Notice>
        )}
        <Button type="submit" variant="primary" className="jx-cc-primary" disabled={tenant === '' || !compact.accepted || starting !== null}>
          {starting !== null && !choices && <Spinner />}
          {t('compact.sso.go')}
        </Button>
        <span role="status" className="jx-sr-only">{starting !== null && starting !== 'lookup' ? t('sso.redirecting') : ''}</span>
      </form>
      {compact.agreement}
      {tab === 'domain'
        ? compact.otherMethods({ size: 'small', note: compact.browserLink && <>{t('compact.sso.browserLead')}{compact.browserLink}</> })
        : <p className="jx-cc-note jx-cc-note-end">{t('compact.sso.searchNote')}</p>}
    </section>
  )
}
