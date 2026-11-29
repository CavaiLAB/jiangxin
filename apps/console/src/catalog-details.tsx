import { Box, Cable } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Model, Upstream } from './api'

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-baseline gap-2 py-2">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="min-w-0 text-sm break-words">{children}</dd>
  </div>
}

export function CatalogDetails({ model, upstream, detailsId }: { model?: Model; upstream?: Upstream; detailsId: string }) {
  const item = model ?? upstream
  if (!item) return null
  const kind = model ? '模型' : '上游'
  const Icon = model ? Box : Cable
  return <aside id={detailsId} tabIndex={-1} aria-label={kind + '详情'} className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
    <div className="bg-panel px-5 py-5 text-panel-foreground">
      <h2 className="flex items-center gap-2 text-xs font-medium text-panel-muted">
        <span className="h-0.5 w-4 bg-signal" aria-hidden="true" />{kind}详情
      </h2>
      <div className="mt-3 flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md border border-panel-muted/40"><Icon className="size-4" aria-hidden="true" /></span>
        <div className="min-w-0">
          <p className="text-lg leading-tight font-semibold break-words">{item.label}</p>
          <code className="mt-1 block font-mono text-xs break-all text-panel-muted">{model?.name ?? upstream?.id}</code>
        </div>
      </div>
    </div>
    <dl className="divide-y divide-border px-5 py-3">
      {model ? <>
        <Detail label="接入服务">{upstream?.label ?? model.upstreamId}</Detail>
        <Detail label="上游模型 ID"><code className="font-mono text-xs break-all">{model.remoteName}</code></Detail>
        <Detail label={model.kind === 'chat' ? '上下文长度' : '向量维度'}>{model.capacity.toLocaleString('zh-CN')} {model.kind === 'chat' ? 'tokens' : '维'}</Detail>
        <Detail label="开放范围">
          {model.allTenants ? '全部租户' : <><span>{model.tenants.length} 个指定租户</span>
            {model.tenants.length > 0 && <ul className="mt-1 max-h-24 space-y-1 overflow-y-auto">
              {model.tenants.map(tenant => <li key={tenant} className="font-mono text-xs break-all text-muted-foreground">{tenant}</li>)}
            </ul>}</>}
        </Detail>
      </> : upstream && <>
        <Detail label="API 地址"><code className="font-mono text-xs break-all">{upstream.baseUrl}</code></Detail>
        {upstream.active && !upstream.reviewed && <Detail label="生效地址"><code className="font-mono text-xs break-all">{upstream.active.baseUrl}</code></Detail>}
        <Detail label="上次检测">{upstream.checkedAt ? new Date(upstream.checkedAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' }) : '尚未检测'}</Detail>
        <Detail label="已发现模型">
          {upstream.discovered.length > 0
            ? <ul className="max-h-32 space-y-1 overflow-y-auto">{upstream.discovered.map(id => <li key={id} className="font-mono text-xs break-all">{id}</li>)}</ul>
            : '暂无记录'}
        </Detail>
      </>}
    </dl>
  </aside>
}
