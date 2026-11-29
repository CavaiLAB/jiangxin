import { Box, Server } from 'lucide-react'
import presets from './provider-presets.json'
import type { Capabilities, DirectoryModel, Model, Upstream } from './api'

export const providers = presets
export type Preset = typeof presets[number]

export function presetFor(item: Upstream) {
  const exact = providers.find(p => p.id === item.catalogId || (!item.catalogId && p.id === item.id))
  return exact ?? providers.find(p => p.url && p.url === item.baseUrl) ?? providers.find(p => p.id === (item.provider === 'gpustack' ? 'gpustack' : 'custom'))!
}
export function Brand({ preset, size = 28 }: { preset: Preset; size?: number }) {
  return <span className="provider-brand" style={{ width: size, height: size }}>
    {preset.icon ? <img src={import.meta.env.BASE_URL + 'model-brands/' + preset.icon + '.svg'} alt="" /> : preset.id === 'gpustack' ? <Box /> : <Server />}
  </span>
}
export const modalities: Record<string, string> = { text: '文本', image: '图片', audio: '音频', video: '视频', pdf: 'PDF', embedding: '向量' }
export const effortLevels = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
export function referenceFor(model: DirectoryModel): Capabilities {
  const known = (values?: string[]) => values?.filter(x => x in modalities) ?? null
  return {
    input: known(model.modalities?.input), output: known(model.modalities?.output),
    contextTokens: model.limit?.context || null, maxInputTokens: model.limit?.input || null, maxOutputTokens: model.limit?.output || null,
    toolCalling: model.toolCalling ?? null, reasoning: model.reasoning ?? null, structuredOutput: model.structuredOutput ?? null,
    efforts: model.reasoningOptions?.find(x => x.type === 'effort')?.values?.filter(x => effortLevels.includes(x)) ?? null,
  }
}
export interface ModelRow { remote: string; registered?: Model; reference?: DirectoryModel; discovered?: boolean }
export function rowsFor(supplier: Upstream, registered: Model[], reference: DirectoryModel[]): ModelRow[] {
  const rows = new Map<string, ModelRow>()
  for (const item of reference) rows.set(item.id, { remote: item.id, reference: item })
  for (const remote of supplier.discovered) rows.set(remote, { ...rows.get(remote), remote, discovered: true })
  const configured = registered.filter(m => m.upstreamId === supplier.id).map(m => ({ ...rows.get(m.remoteName), remote: m.remoteName, registered: m }))
  for (const row of configured) rows.delete(row.remote)
  return [...configured, ...Array.from(rows.values()).sort((a,b) => Number(!!b.discovered) - Number(!!a.discovered) || a.remote.localeCompare(b.remote))]
}
export function kindFor(row: ModelRow): Model['kind'] {
  return row.registered?.kind ?? (/embed/i.test(row.reference?.family || row.remote) || row.reference?.modalities?.output?.includes('embedding') ? 'embedding' : 'chat')
}
