import { useRef, type ComponentProps, type ReactNode } from 'react'
import {
  Badge, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@jx/ui-kit/standalone'
import { Box, Cable, Ellipsis, Pencil, Power, Radio, Trash2, UsersRound, Waypoints } from 'lucide-react'
import type { Model, Upstream } from './api'

export type CatalogEditor =
  | { type: 'upstream'; item?: Upstream }
  | { type: 'model'; item?: Model }
  | { type: 'discover'; item: Upstream }
  | { type: 'remove'; resource: 'models' | 'upstreams'; id: string; label: string; revision: number }

type OpenEditor = (editor: CatalogEditor, trigger: HTMLElement | null) => void
type MenuAction = { label: string; icon: ReactNode; disabled?: boolean; reason?: string; destructive?: boolean; run(trigger: HTMLElement | null): void }

function RowActions({ label, busy, edit, actions }: {
  label: string; busy: boolean; edit(trigger: HTMLElement): void; actions: MenuAction[]
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return <div className="flex items-center justify-end gap-0.5">
    <Button size="sm" variant="ghost" className="px-2 text-link max-sm:size-11" disabled={busy} aria-label={'编辑' + label} onClick={e => edit(e.currentTarget)}>
      <Pencil aria-hidden="true" className="size-3.5" /><span className="hidden sm:inline">编辑</span>
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger ref={trigger} render={<Button size="icon-sm" variant="ghost" className="max-sm:size-11" />} disabled={busy}
        aria-label={label + '的更多操作'}><Ellipsis aria-hidden="true" /></DropdownMenuTrigger>
      <DropdownMenuContent>{actions.map(action => (
        <DropdownMenuItem key={action.label} variant={action.destructive ? 'destructive' : undefined} disabled={action.disabled}
          title={action.reason} aria-label={action.label} aria-description={action.reason} onClick={() => action.run(trigger.current)}>
          {action.icon}{action.label}
        </DropdownMenuItem>
      ))}</DropdownMenuContent>
    </DropdownMenu>
  </div>
}

function Status({ children, variant }: { children: ReactNode; variant: ComponentProps<typeof Badge>['variant'] }) {
  return <Badge variant={variant}><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{children}</Badge>
}

type Selection = { selected: string | undefined; onSelect(id: string): void; detailsId: string }
function Identity({ icon, label, id, children, active, onSelect, detailsId }: {
  icon: ReactNode; label: string; id: string; children?: ReactNode; active: boolean; onSelect(id: string): void; detailsId: string
}) {
  return <div className="flex min-w-0 items-start gap-3">
    <span aria-hidden="true" className="mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-md border border-border bg-sunken text-muted-foreground sm:flex [&_svg]:size-4">{icon}</span>
    <div className="min-w-0">
      <Button variant="link" aria-label={'查看' + label + '详情'} aria-controls={detailsId} aria-pressed={active}
        className="max-w-full justify-start text-left font-semibold whitespace-normal text-foreground" onClick={() => onSelect(id)}>{label}</Button>
      <code className="block font-mono text-xs break-all text-muted-foreground">{id}</code>
      {children}
    </div>
  </div>
}

export function ModelTable({ models, sources, busy, open, publish, selected, onSelect, detailsId }: Selection & {
  models: Model[]; sources: Map<string, Upstream>; busy: boolean; open: OpenEditor; publish(model: Model): void
}) {
  return <Table aria-label="模型目录">
    <TableHeader><TableRow>
      <TableHead scope="col">模型名称</TableHead>
      <TableHead scope="col" className="hidden md:table-cell">上游与用途</TableHead>
      <TableHead scope="col" className="hidden sm:table-cell">开放范围</TableHead>
      <TableHead scope="col">状态</TableHead>
      <TableHead scope="col" className="text-right">操作</TableHead>
    </TableRow></TableHeader>
    <TableBody>{models.map(model => {
      const source = sources.get(model.upstreamId)
      const upstream = source?.label ?? model.upstreamId
      const use = (model.kind === 'chat' ? '对话' : '向量嵌入') + ' · ' + model.capacity.toLocaleString('zh-CN') + (model.kind === 'chat' ? ' tokens' : ' 维')
      const scope = model.allTenants ? '全部租户' : model.tenants.length + ' 个租户'
      const remove: CatalogEditor = { type: 'remove', resource: 'models', id: model.name, label: model.label, revision: model.revision }
      return <TableRow key={model.name} className={selected === model.name ? 'bg-sunken/70' : undefined}>
        <TableCell><Identity icon={model.kind === 'chat' ? <Box /> : <Waypoints />} label={model.label} id={model.name} active={selected === model.name} onSelect={onSelect} detailsId={detailsId}>
          <div className="mt-1 text-xs break-words text-muted-foreground md:hidden">{upstream} · {use}</div>
          <div className="text-xs text-muted-foreground sm:hidden">{scope}</div>
        </Identity></TableCell>
        <TableCell className="hidden md:table-cell"><div>{upstream}</div><div className="mt-0.5 text-xs text-muted-foreground">{use}</div></TableCell>
        <TableCell className="hidden sm:table-cell"><span className="inline-flex items-center gap-1.5"><UsersRound className="size-4 text-subtle-foreground" />{scope}</span></TableCell>
        <TableCell><Status variant={model.enabled ? 'success' : 'neutral'}>{model.enabled ? '已上线' : '已下线'}</Status></TableCell>
        <TableCell><RowActions busy={busy} label={model.label} edit={trigger => open({ type: 'model', item: model }, trigger)} actions={[
          { label: model.enabled ? '下线模型' : '上线模型', icon: <Power />, disabled: !model.enabled && !source?.active, reason: !model.enabled && !source?.active ? '上游出口通过评审后可上线' : undefined, run: () => publish(model) },
          { label: '移除模型', icon: <Trash2 />, disabled: model.enabled, reason: model.enabled ? '下线后可移除' : undefined, destructive: true, run: trigger => open(remove, trigger) },
        ]} /></TableCell>
      </TableRow>
    })}</TableBody>
  </Table>
}

const providerName = { 'openai-compatible': 'OpenAI 兼容接口', gpustack: 'GPUStack' } as const
const healthLabel = { healthy: '连接正常', unavailable: '连接失败', unknown: '尚未检测' } as const
const healthVariant = { healthy: 'success', unavailable: 'danger', unknown: 'neutral' } as const
const checkTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })

export function UpstreamTable({ upstreams, models, busy, open, selected, onSelect, detailsId }: Selection & {
  upstreams: Upstream[]; models: Model[]; busy: boolean; open: OpenEditor
}) {
  return <Table aria-label="上游服务">
    <TableHeader><TableRow>
      <TableHead scope="col">上游名称</TableHead>
      <TableHead scope="col" className="hidden md:table-cell">接口与地址</TableHead>
      <TableHead scope="col" className="hidden sm:table-cell">出口评审</TableHead>
      <TableHead scope="col">连接状态</TableHead>
      <TableHead scope="col" className="text-right">操作</TableHead>
    </TableRow></TableHeader>
    <TableBody>{upstreams.map(upstream => {
      const inUse = models.some(m => m.upstreamId === upstream.id)
      const review = <><Status variant={upstream.reviewed ? 'neutral' : 'warning'}>{upstream.reviewed ? '已评审' : '待评审'}</Status>
        {!upstream.reviewed && upstream.active && <div className="mt-1 text-xs break-all text-muted-foreground">当前出口 {upstream.active.baseUrl}</div>}</>
      const connection = <><div>{providerName[upstream.provider]}</div><div className="mt-0.5 font-mono text-xs break-all text-muted-foreground">{upstream.baseUrl}</div></>
      return <TableRow key={upstream.id} className={selected === upstream.id ? 'bg-sunken/70' : undefined}>
        <TableCell><Identity icon={<Cable />} label={upstream.label} id={upstream.id} active={selected === upstream.id} onSelect={onSelect} detailsId={detailsId}>
          <div className="mt-1 text-xs text-muted-foreground md:hidden">{connection}</div>
          <div className="mt-1 sm:hidden">{review}</div>
        </Identity></TableCell>
        <TableCell className="hidden max-w-72 md:table-cell">{connection}</TableCell>
        <TableCell className="hidden sm:table-cell">{review}</TableCell>
        <TableCell><Status variant={healthVariant[upstream.health]}>{healthLabel[upstream.health]}</Status>
          {upstream.checkedAt && <div className="mt-1 text-xs text-muted-foreground">{checkTime.format(new Date(upstream.checkedAt))} · {upstream.discovered.length} 个模型</div>}
        </TableCell>
        <TableCell><RowActions label={upstream.label} busy={busy} edit={trigger => open({ type: 'upstream', item: upstream }, trigger)} actions={[
          { label: '检测并同步', icon: <Radio />, disabled: !upstream.active, reason: upstream.active ? undefined : '上游出口通过评审后可检测', run: trigger => open({ type: 'discover', item: upstream }, trigger) },
          { label: '移除上游', icon: <Trash2 />, destructive: true, disabled: inUse, reason: inUse ? '移除使用该上游的模型后可移除' : undefined,
            run: trigger => open({ type: 'remove', resource: 'upstreams', id: upstream.id, label: upstream.label, revision: upstream.revision }, trigger) },
        ]} /></TableCell>
      </TableRow>
    })}</TableBody>
  </Table>
}
