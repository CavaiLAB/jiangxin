import { Box, Server } from 'lucide-react'
import jiangxinMark from '../../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import presets from '@jx/console-workbench/provider-presets.json'
import type { Capabilities, DeploymentSource, DirectoryModel, DirectoryProvider, Model, Provider, Upstream } from './api.ts'

export interface Preset {
  id: string; label: string; icon: string | null; group: string; url: string
  documentation?: string; endpointNote?: string; legacyUrls?: string[]; modelCount?: number
}
export const providers: Preset[] = presets

export const isSelfHostedProvider = (provider: Provider) => provider === 'gpuworks' || provider === 'gpustack'

const publisherIcons: Record<string, string> = {
  openai:'openai', anthropic:'anthropic', google:'gemini', deepseek:'deepseek', 'deepseek-ai':'deepseek',
  qwen:'qwen', alibaba:'qwen', 'meta-llama':'meta', meta:'meta', mistralai:'mistral', mistral:'mistral',
  moonshotai:'moonshot', 'z-ai':'zai', zai:'zai', zhipuai:'zhipu', minimax:'minimax', 'x-ai':'xai', xai:'xai',
  baai:'baai', nvidia:'nvidia', openrouter:'openrouter', groq:'groq', togetherai:'together',
  'fireworks-ai':'fireworks', stepfun:'stepfun', xiaomi:'xiaomimimo', siliconflow:'siliconcloud',
  volcengine:'volcengine', 'ollama-cloud':'ollama', ollama:'ollama',
}

export function inferBrandIcon(id: string): string | null {
  const lower = id.toLowerCase()
  if (publisherIcons[lower]) return publisherIcons[lower]!
  const parts = lower.split('/')
  const owner = parts.length > 1 ? publisherIcons[parts[0]!.replace(/^~/, '')] : undefined
  if (owner) return owner
  const family = /^(deepseek|qwen|claude|gemini|kimi|glm|mimo|minimax|grok|llama|doubao)(?:[-._]|[0-9]|$)/.exec(parts.at(-1) ?? '')
  const families: Record<string, string> = {
    deepseek:'deepseek', qwen:'qwen', claude:'anthropic', gemini:'gemini', kimi:'moonshot',
    glm:'zhipu', mimo:'xiaomimimo', minimax:'minimax', grok:'xai', llama:'meta', doubao:'volcengine',
  }
  return family ? (families[family[1]!] ?? null) : null
}

export function mergeDynamicProviders(dynamic?: readonly DirectoryProvider[]): Preset[] {
  if (!dynamic?.length) return providers
  const knownIds = new Set(providers.map(p => p.id))
  const dynamicById = new Map(dynamic.map(d => [d.id, d]))
  const enrichedPresets = providers.map(p => {
    const remote = dynamicById.get(p.id)
    if (!remote) return p
    return {
      ...p,
      url: p.url || remote.baseUrl || '',
      documentation: p.documentation || remote.documentation || undefined,
      modelCount: remote.modelCount,
    }
  })
  const extras: Preset[] = dynamic
    .filter(d => !knownIds.has(d.id) && d.baseUrl)
    .map(d => ({
      id: d.id,
      label: d.name || d.id,
      icon: inferBrandIcon(d.id),
      group: '公开目录',
      url: d.baseUrl ?? '',
      documentation: d.documentation ?? undefined,
      modelCount: d.modelCount,
    }))
  if (!extras.length) return enrichedPresets
  const customIndex = enrichedPresets.findIndex(p => p.id === 'custom')
  if (customIndex < 0) return [...enrichedPresets, ...extras]
  return [...enrichedPresets.slice(0, customIndex), ...extras, ...enrichedPresets.slice(customIndex)]
}

export function presetFor(item: Upstream, catalogProviders: readonly Preset[] = providers): Preset {
  if (isSelfHostedProvider(item.provider)) return catalogProviders.find(p => p.id === 'gpuworks') ?? providers[0]!
  const exact = catalogProviders.find(p => p.id === (item.catalogId || item.id))
  if (exact) return exact
  const byUrl = catalogProviders.find(p => (p.url && p.url === item.baseUrl) || p.legacyUrls?.includes(item.baseUrl))
  if (byUrl) return byUrl
  if (item.catalogId && item.catalogId !== 'custom') {
    return {
      id: item.catalogId,
      label: item.label || item.catalogId,
      icon: inferBrandIcon(item.catalogId),
      group: '公开目录',
      url: item.baseUrl,
    }
  }
  return catalogProviders.find(p => p.id === 'custom') ?? providers.at(-1)!
}

export function Brand({ preset, modelId, size = 28 }: { preset: Preset; modelId?: string; size?: number }) {
  const icon = (modelId && inferBrandIcon(modelId)) || preset.icon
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
