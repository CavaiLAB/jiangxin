import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { message, RequestError, type ModelGatewayApi, type PlaygroundMessage } from './api'

export function createPlayground(api: ModelGatewayApi) {
  return function Playground({ onAccessError }: { onAccessError(error: unknown): void }) {
    const [models, setModels] = useState<{ id: string }[]>()
    const [model, selectModel] = useState('')
    const [prompt, setPrompt] = useState('')
    const [history, setHistory] = useState<PlaygroundMessage[]>([])
    const [busy, setBusy] = useState(false)
    const [error, report] = useState('')
    useEffect(() => {
      const abort = new AbortController()
      void api.playgroundModels!(abort.signal).then(result => {
        if (abort.signal.aborted) return
        setModels(result.data)
        selectModel(result.data[0]?.id ?? '')
      }, e => {
        if (abort.signal.aborted) return
        report(message(e)); onAccessError(e)
      })
      return () => abort.abort()
    }, [onAccessError])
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
        report(e instanceof RequestError && e.status === 429 ? '当前调用达到限额，请稍后重试。' : message(e))
        onAccessError(e)
      } finally { setBusy(false) }
    }
    return <section className="model-page">
      <header className="model-heading"><div><h1>试验场</h1></div></header>
      {error && <Notice role="alert" tone="danger"><NoticeDescription>{error}</NoticeDescription></Notice>}
      {!models && !error && <Spinner />}
      {models?.length === 0 && <p>当前工作空间没有开放的对话模型。</p>}
      {!!models?.length && <form className="model-playground" onSubmit={event => void send(event)}>
        <div className="row-actions">
          <label>对话模型 <select value={model} disabled={busy} onChange={event => {
            selectModel(event.target.value); setHistory([]); report('')
          }}>{models.map(row => <option key={row.id} value={row.id}>{row.id}</option>)}</select></label>
          <Button type="button" variant="outline" disabled={busy || history.length === 0} onClick={() => { setHistory([]); report('') }}>清空对话</Button>
        </div>
        <ol aria-label="对话记录" aria-live="polite">
          {history.map((turn, index) => <li key={index}><strong>{turn.role === 'user' ? '你' : '模型'}</strong><p>{turn.content}</p></li>)}
        </ol>
        <label className="model-playground-prompt">消息<textarea value={prompt} rows={4} onChange={event => setPrompt(event.target.value)} required disabled={busy} /></label>
        <Button type="submit" variant="primary" disabled={busy || !prompt.trim()}>{busy ? '等待模型回复' : '发送'}</Button>
      </form>}
    </section>
  }
}
