import { Box, Server } from 'lucide-react'
import jiangxinMark from '../../brand-theme/src/client/assets/mark-192.png'
import presets from './provider-presets.json'
import type { Capabilities, DeploymentSource, DirectoryModel, Model, Provider, Upstream } from './api.ts'

export interface Preset {
  id: string; label: string; icon: string | null; group: string; url: string
  documentation?: string; endpointNote?: string; legacyUrls?: string[]
}
export const providers: Preset[] = presets

export const isSelfHostedProvider = (provider: Provider) => provider === 'gpuworks' || provider === 'gpustack'

export function presetFor(item: Upstream) {
  if (isSelfHostedProvider(item.provider)) return providers.find(p => p.id === 'gpuworks')!
  const exact = providers.find(p => p.id === (item.catalogId || item.id))
  return exact ?? providers.find(p => (p.url && p.url === item.baseUrl) || p.legacyUrls?.includes(item.baseUrl)) ?? providers.find(p => p.id === 'custom')!
}
const publisherIcons: Record<string, string> = {
  openai:'openai', anthropic:'anthropic', google:'gemini', deepseek:'deepseek', 'deepseek-ai':'deepseek',
  qwen:'qwen', alibaba:'qwen', 'meta-llama':'meta', meta:'meta', mistralai:'mistral', moonshotai:'moonshot',
  'z-ai':'zai', zhipuai:'zhipu', minimax:'minimax', 'x-ai':'xai', xai:'xai', baai:'baai', nvidia:'nvidia',
}
function modelIcon(id: string) {
  const parts = id.toLowerCase().split('/')
  const owner = parts.length > 1 ? publisherIcons[parts[0]!.replace(/^~/, '')] : undefined
  if (owner) return owner
  const family = /^(deepseek|qwen|claude|gemini|kimi|glm|mimo|minimax|grok|llama|doubao)(?:[-._]|[0-9]|$)/.exec(parts.at(-1) ?? '')
  const families: Record<string, string> = { deepseek:'deepseek', qwen:'qwen', claude:'anthropic', gemini:'gemini', kimi:'moonshot', glm:'zhipu', mimo:'xiaomimimo', minimax:'minimax', grok:'xai', llama:'meta', doubao:'volcengine' }
  return family ? families[family[1]!] : undefined
}
export function Brand({ preset, modelId, size = 28 }: { preset: Preset; modelId?: string; size?: number }) {
  const icon = (modelId && modelIcon(modelId)) || preset.icon
  const supplierMark = !modelId && preset.id === 'gpuworks' ? jiangxinMark : undefined
  const src = icon ? import.meta.env.BASE_URL + 'model-brands/' + icon + '.svg' : supplierMark
  return <span className="provider-brand" style={{ width: size, height: size }}>
    {src ? <img src={src} alt="" /> : preset.id === 'gpuworks' ? <Box /> : <Server />}
  </span>
}
export const modalities: Record<string, string> = { text: '文本', image: '图片', audio: '音频', video: '视频', pdf: 'PDF', embedding: '向量' }
export function logicalId(remote: string, fallback: string) {
  return (remote.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+/, '') || fallback).slice(0, 96)
}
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
export interface ModelRow { remote: string; registered?: Model; reference?: DirectoryModel; discovered?: boolean; candidate?: boolean; source?: DeploymentSource }
export function rowsFor(supplier: Upstream, registered: Model[], reference: DirectoryModel[]): ModelRow[] {
  const rows = new Map<string, ModelRow>()
  for (const item of reference) rows.set(item.id, { remote: item.id, reference: item })
  for (const remote of supplier.discovered) rows.set(remote, { ...rows.get(remote), remote, discovered: true })
  for (const remote of supplier.candidateModels ?? []) rows.set(remote, { ...rows.get(remote), remote, candidate: true })
  const sources = new Map((supplier.deploymentSources ?? []).map(source => [source.servedName, source]))
  for (const row of rows.values()) row.source = sources.get(row.remote)
  const configured = registered.filter(m => m.upstreamId === supplier.id).map(m => ({ ...rows.get(m.remoteName), remote: m.remoteName, registered: m, source: sources.get(m.remoteName) }))
  for (const row of configured) rows.delete(row.remote)
  return [...configured, ...Array.from(rows.values()).sort((a,b) => Number(!!b.discovered) - Number(!!a.discovered) || a.remote.localeCompare(b.remote))]
}
export function kindFor(row: ModelRow): Model['kind'] {
  return row.registered?.kind ?? (/embed/i.test(row.reference?.family || row.remote) || row.reference?.modalities?.output?.includes('embedding') ? 'embedding' : 'chat')
}
