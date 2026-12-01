import { readFileSync } from 'node:fs'
import { Service } from '@deepseek-ai/cordis'
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai'
import { resolveProfiles } from '@jx/pinned-profile'

export const name = 'jx-workspace-models'
export const inject = ['llm']
const route = 'jiangxin'
const noModels = '现在没有可用的模型：请先登录匠心工业智能体平台；已经登录的话，是平台还没有向你开放模型，请联系管理员。'

export function apply(ctx) {
  const base = new URL(process.env.JX_MODEL_BROKER)
  const key = readFileSync(process.env.JX_MODEL_TICKET_FILE, 'utf8').trim()
  let models = []
  let profiles = new Map()
  let signature
  let loading
  let preferred

  async function readCatalog() {
    const res = await fetch(new URL('catalog', base), {
      headers: { Authorization: 'Bearer ' + key }, redirect: 'error', signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error('暂时无法读取平台开放的模型')
    const published = (await res.json()).filter(m => m.kind === 'chat')
    if (!published.every(m => typeof m.name === 'string' && typeof m.label === 'string' && Number.isSafeInteger(m.capacity) && m.capacity > 0))
      throw new Error('模型目录格式无效')
    const next = JSON.stringify(published)
    if (signature === next) return
    profiles = published.length ? resolveProfiles({ [route]: {
      displayName: '匠心模型服务', timeoutMs: 600000, streamIdleTimeoutMs: 600000, api: 'openai-completions', baseURL: new URL('v1', base).href,
      compat: { supportsDeveloperRole: false, maxTokensField: 'max_tokens' },
      models: published.map(m => ({ id: m.name, name: m.label, contextWindow: m.capacity,
        maxTokens: Math.min(4096, Math.max(1, Math.floor(m.capacity / 4))), reasoningEfforts: false })),
    } }) : new Map()
    models = published
    signature = next
  }
  async function refresh() {
    loading ??= readCatalog().catch(error => { models = []; profiles = new Map(); signature = undefined; throw error })
      .finally(() => { loading = undefined })
    await loading
  }
  class ManagedAdapter extends PiAiAdapter {
    providerInfo() { return { id: route, name: '匠心模型服务' } }
    async listModels(provider) {
      await refresh()
      return models.length ? super.listModels(provider) : []
    }
    async resolveModel(provider, model) {
      await refresh()
      return super.resolveModel(provider, model)
    }
    async prepareCall(provider, model, signal) {
      await refresh()
      // 目录里没有可用的模型时，在发对话之前说清楚。DSH 照原文显示这里抛出的错误；
      // 不抛的话会落到它自己的英文报错（NO_ADAPTER）。会话还没选过模型时 DSH 在这之前就停了，走不到这里。
      if (!models.length) throw new Error(noModels)
      return super.prepareCall(provider, model, signal)
    }
  }
  class WorkspaceDefault extends Service {
    constructor() { super(ctx, 'agentDefaultModel') }
    currentSelection() {
      return { provider: route, model: models.find(m => m.name === preferred)?.name ?? models[0]?.name ?? '' }
    }
    async saveSelection(selection) {
      await refresh()
      if (selection.provider !== route || !models.some(m => m.name === selection.model)) throw new Error('请选择已开放的模型')
      preferred = selection.model
    }
  }
  new WorkspaceDefault()
  ctx.llm.registerAdapter([route], new ManagedAdapter({
    profiles: () => profiles, resolveApiKey: async () => key,
    auth: { authContext: { env: async () => undefined, fileExists: async () => false } },
  }))
  ctx.on('ready', () => { void refresh().catch(() => {}) })
}
