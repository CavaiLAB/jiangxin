import { isRequestAborted } from '@jx/platform/contracts'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner } from '@jx/ui-kit'
import { message, RequestError, type ModelGatewayApi, type PlaygroundMessage, type PlaygroundQuota } from './api'

const credits = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 12 })
const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function resetLabel(date?: string) {
  if (!date) return ''
  const reset = new Date(date)
  return Number.isNaN(reset.getTime()) ? '' : time.format(reset) + '（北京时间）'
}

export function createPlayground(api: ModelGatewayApi) {
  return function Playground({ onAccessError }: { onAccessError(error: unknown): void }) {
    const [models, setModels] = useState<{ id: string }[]>()
    const [model, selectModel] = useState('')
    const [prompt, setPrompt] = useState('')
    const [history, setHistory] = useState<PlaygroundMessage[]>([])
    const [busy, setBusy] = useState(false)
    const [error, report] = useState('')
    const [quota, setQuota] = useState<PlaygroundQuota>()
    const [quotaUnavailable, setQuotaUnavailable] = useState(false)
    const [revision, refreshQuota] = useState(0)
    useEffect(() => {
      const abort = new AbortController()
      void api.playgroundModels!(abort.signal).then(result => {
        if (abort.signal.aborted) return
        setModels(result.data)
        selectModel(result.data[0]?.id ?? '')
      }, e => {
        if (isRequestAborted(e, abort.signal)) return
        report(message(e)); onAccessError(e)
      })
      return () => abort.abort()
    }, [onAccessError])
    useEffect(() => {
      if (!api.playgroundQuota) return
      const abort = new AbortController()
      void api.playgroundQuota(abort.signal).then(value => {
        if (abort.signal.aborted) return
        setQuota(value); setQuotaUnavailable(false)
      }, () => {
        if (abort.signal.aborted) return
        setQuota(undefined); setQuotaUnavailable(true)
      })
      return () => abort.abort()
    }, [revision])
    async function send(event: FormEvent<HTMLFormElement>) {
      event.preventDefault()
      const text = prompt.trim()
      if (!text || !model || busy) return
      const turn: PlaygroundMessage[] = [...history, { role: 'user', content: text }]
      setBusy(true); report('')
      try {
        const reply = await api.playgroundChat!(model, turn)
        const answer = reply.choices[0]?.message.content ?? reply.choices[0]?.message.reasoning_content
        if (!answer) { report('推理服务没有返回回复。'); return }
        setHistory([...turn, { role: 'assistant', content: answer }])
        setPrompt('')
      } catch (e) {
        if (e instanceof RequestError && e.status === 429) {
          const reset = resetLabel(e.resetAt)
          report(e.code === 'insufficient_quota'
            ? '当前模型组的积分额度已用尽。' + (reset ? reset + '重置。' : '')
            : '已达到每分钟 Token 限额，请稍后重试。')
        } else report(message(e))
        onAccessError(e)
      } finally { setBusy(false); refreshQuota(value => value + 1) }
    }
    const bucket = quota?.items.find(item => item.models.includes(model))
    return <section className="jx-content-wrapper vertical" aria-label="试验场">
      <h1 className="jx-visually-hidden">试验场</h1>
      <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
        <div className="jx-tools">
          <strong className="jx-inline-entity-heading">模型对话试验场</strong>
          {!!models?.length && (
            <label>
              对话模型
              <Select value={model} disabled={busy} items={models.map(({ id }) => ({ value: id, label: id }))}
                onValueChange={next => { if (next && next !== model) { selectModel(next); setHistory([]); report('') } }}>
                <SelectTrigger aria-label="对话模型"><SelectValue /></SelectTrigger>
                <SelectContent>{models.map(row => <SelectItem key={row.id} value={row.id}>{row.id}</SelectItem>)}</SelectContent>
              </Select>
            </label>
          )}
          {quotaUnavailable && <span className="jx-muted" role="status">暂时无法读取积分额度。</span>}
          {bucket && quota && (
            <span className="jx-muted" role="status">
              已用积分 {credits.format(bucket.usedCredits)} · 剩余 {bucket.remainingCredits == null ? '不限' : credits.format(bucket.remainingCredits)}
              {' · '}{resetLabel(quota.resetAt)}重置{!quota.enabled && ' · 积分拦截已关闭'}
            </span>
          )}
        </div>
        <div className="jx-tools">
          {!!models?.length && (
            <Button type="button" size="sm" variant="outline" disabled={busy || history.length === 0} onClick={() => { setHistory([]); report('') }}>清空对话</Button>
          )}
        </div>
      </div>
      <div className="jx-plugin-catalog-scroll" style={{ display: 'grid', gap: 14 }}>
        {error && <Notice role="alert" tone="danger"><NoticeDescription>{error}</NoticeDescription></Notice>}
        {!models && !error && <div className="jx-work-status"><Spinner /></div>}
        {models?.length === 0 && <p className="jx-empty">当前工作空间没有开放的对话模型。</p>}
        {!!models?.length && <form className="model-playground" onSubmit={event => void send(event)}>
          {quota?.enabled && bucket?.low && <Notice tone="neutral" role="status"><NoticeDescription>当前模型组积分余额已不足一成。</NoticeDescription></Notice>}
          <ol aria-label="对话记录" aria-live="polite">
            {history.map((turn, index) => <li key={index}><strong>{turn.role === 'user' ? '你' : '模型'}</strong><p>{turn.content}</p></li>)}
          </ol>
          <label className="model-playground-prompt">消息<textarea value={prompt} rows={4} onChange={event => setPrompt(event.target.value)} required disabled={busy} /></label>
          <div className="jx-tools">
            <Button type="submit" variant="primary" disabled={busy || !prompt.trim()}>{busy ? '等待模型回复' : '发送'}</Button>
          </div>
        </form>}
      </div>
    </section>
  }
}
