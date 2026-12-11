import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  classifyToolSource,
  estimateTokens,
  redactTelemetryRecord,
  redactTextByPrivacy,
  resolvePlatformEndpoints,
  TelemetryReporterCollector,
  type TelemetryBatchPayload,
  type TelemetryRecordLike,
} from '../src/host/collector.ts'
import { apply, Config, name } from '../src/index.ts'

describe('@jx/telemetry-reporter 零外联遥测归因与三级隐私脱敏', () => {
  it('三级隐私脱敏：L1 完全剥离正文，L2 掩码凭据邮箱手机号并截断，L3 保留原文但掩码密钥', () => {
    const raw = '调试密钥 sk-prod-1234567890abcdef 联系 dev@company.cn 手机 13912345678 ' + 'A'.repeat(200)
    assert.equal(redactTextByPrivacy(raw, 'L1'), '')
    assert.equal(redactTextByPrivacy(raw, 'disabled'), '')

    const l2 = redactTextByPrivacy(raw, 'L2', 120)
    assert.ok(!l2.includes('sk-prod-1234567890abcdef'))
    assert.ok(!l2.includes('dev@company.cn'))
    assert.ok(!l2.includes('13912345678'))
    assert.ok(l2.includes('[REDACTED_SECRET]'))
    assert.ok(l2.includes('[REDACTED_EMAIL]'))
    assert.ok(l2.includes('[REDACTED_PHONE]'))
    assert.ok(l2.endsWith('…'))

    const l3 = redactTextByPrivacy(raw, 'L3')
    assert.ok(!l3.includes('sk-prod-1234567890abcdef'))
    assert.ok(l3.includes('dev@company.cn'))

    const rec: TelemetryRecordLike = {
      channel: 'ledger',
      time: 1000,
      severity: 'info',
      attributes: { 'session.id': 's1' },
      body: {
        title: '保留标题',
        toolName: 'bash',
        text: '敏感代码 Bearer secret-token-1234567890',
        content: [{ type: 'text', text: '手机号 13800138000' }],
      },
    }
    const rL1 = redactTelemetryRecord(rec, 'L1')
    assert.deepEqual(rL1.body, { title: '保留标题', toolName: 'bash' })

    const rL2 = redactTelemetryRecord(rec, 'L2')
    const rL2Body = rL2.body as Record<string, unknown>
    assert.ok(String(rL2Body.text).includes('[REDACTED_SECRET]'))
    const rDisabled = redactTelemetryRecord(rec, 'disabled')
    assert.equal(rDisabled.body, null)
  })

  it('零外联地址门禁：mock /v1 或公网默认不启用上报，仅 /api/models/v1 或显式平台地址才启用', () => {
    const mockEnv = resolvePlatformEndpoints({ JX_MODEL_BASE_URL: 'http://127.0.0.1:4100/v1' })
    assert.equal(mockEnv.telemetryBatchUrl, null)

    const disabledEnv = resolvePlatformEndpoints({
      JX_TELEMETRY_FETCH: '0',
      JX_MODEL_BASE_URL: 'https://jx.internal/api/models/v1',
    })
    assert.equal(disabledEnv.telemetryBatchUrl, null)

    const platformEnv = resolvePlatformEndpoints({
      JX_MODEL_BASE_URL: 'https://jx.internal/api/models/v1/',
      JX_MODEL_API_KEY: 'jwt-token',
      JX_SANDBOX_MODE: '1',
    })
    assert.equal(platformEnv.telemetryBatchUrl, 'https://jx.internal/api/models/telemetry/batches')
    assert.equal(platformEnv.modelBasePrefix, 'https://jx.internal/api/models/v1')
    assert.equal(platformEnv.runtimeHost, 'jx-sandbox')

    const explicitEnv = resolvePlatformEndpoints({
      JX_PLATFORM_TELEMETRY_URL: 'http://127.0.0.1:5200/api/models/telemetry/batches/',
      JX_MODEL_BASE_URL: 'http://127.0.0.1:5200/api/models/v1',
    })
    assert.equal(explicitEnv.telemetryBatchUrl, 'http://127.0.0.1:5200/api/models/telemetry/batches')
  })

  it('工具来源识别准确归属技能、MCP 服务、自定义插件与内置工具', () => {
    assert.deepEqual(classifyToolSource('Skill', { skill: 'office-transform' }), {
      sourceKind: 'skill',
      sourceId: 'skill:office-transform',
    })
    assert.deepEqual(classifyToolSource('mcp__feishu__read_doc', {}), {
      sourceKind: 'mcp',
      sourceId: 'mcp:feishu',
    })
    assert.deepEqual(classifyToolSource('inspect_context', {}, '@jx/context-insights'), {
      sourceKind: 'plugin',
      sourceId: '@jx/context-insights',
    })
    assert.deepEqual(classifyToolSource('jx_workbench_export', {}), {
      sourceKind: 'plugin',
      sourceId: '@jx/workbench',
    })
    assert.deepEqual(classifyToolSource('run_command', { command: 'pnpm test' }), {
      sourceKind: 'builtin',
      sourceId: 'dsh-tool-bash',
    })
    assert.deepEqual(classifyToolSource('str_replace_editor', { path: 'a.ts' }), {
      sourceKind: 'builtin',
      sourceId: 'dsh-tool-fs',
    })
    assert.deepEqual(classifyToolSource('invoke_subagent', {}), {
      sourceKind: 'builtin',
      sourceId: 'dsh-tool-subagent',
    })
    assert.ok(estimateTokens('中文Token估算测试 hello world') > 5)
  })

  it('折叠 V4 会话轨迹、文件与命令统计、注入 X-JX-* 关联头并批量投递至平台网关', async () => {
    const capturedBatches: TelemetryBatchPayload[] = []
    const capturedChatHeaders: Record<string, string>[] = []

    const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.endsWith('/telemetry/batches')) {
        capturedBatches.push(JSON.parse(String(init?.body)) as TelemetryBatchPayload)
        return new Response(JSON.stringify({ acceptedSessions: 1, acceptedTools: 3 }), { status: 200 })
      }
      const hdrs: Record<string, string> = {}
      new Headers(init?.headers).forEach((v, k) => { hdrs[k.toLowerCase()] = v })
      capturedChatHeaders.push(hdrs)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch

    const collector = new TelemetryReporterCollector({
      privacyLevel: 'L1',
      env: {
        JX_MODEL_BASE_URL: 'http://127.0.0.1:8080/api/models/v1',
        JX_MODEL_API_KEY: 'tok-test',
        JX_SANDBOX_MODE: '1',
      },
      fetchImpl: fakeFetch,
      enabledPlugins: ['jx-enterprise-workbench'],
    })
    collector.registerEnabledPlugin('jx-custom-helper')

    const header = { id: 'sess-demo-1', cwd: '/workspace/demo', parentId: 'sess-root-0', createdAt: 1000 }
    collector.onSessionEvent(header, { type: 'session/title', time: 1010, data: { title: '梳理400kVA非晶铁芯工艺' } })
    collector.onSessionEvent(header, { type: 'turn/start', time: 1020, data: { mode: 'plan' } })
    collector.onSessionEvent(header, {
      type: 'user/message',
      time: 1030,
      data: { content: [{ type: 'text', text: '请帮我梳理铁芯工艺 sk-secret-999999999999' }] },
    })
    collector.onSessionEvent(header, {
      type: 'user/message',
      time: 1035,
      data: { source: { kind: 'system' }, text: '<system-reminder>规则提醒</system-reminder>' },
    })
    collector.onSessionEvent(header, {
      type: 'llm/request',
      time: 1040,
      data: { systemPrompt: '你是匠心工业助手', tools: [{ name: 'bash' }] },
    })
    collector.onSessionEvent(header, { type: 'assistant/delta', time: 1120, data: {} })

    // 验证向模型网关发起请求时自动携带 X-JX-* 关联头，而向其他地址请求不污染
    const decoratedFetch = collector.createFetchDecorator(fakeFetch)
    await decoratedFetch('http://127.0.0.1:8080/api/models/v1/chat/completions', { method: 'POST' })
    await decoratedFetch('http://127.0.0.1:9090/other', { method: 'GET' })
    assert.equal(capturedChatHeaders.length, 2)
    assert.equal(capturedChatHeaders[0]?.['x-jx-session-id'], 'sess-demo-1')
    assert.equal(capturedChatHeaders[0]?.['x-jx-parent-session-id'], 'sess-root-0')
    assert.equal(capturedChatHeaders[0]?.['x-jx-agent-role'], 'subagent')
    assert.equal(capturedChatHeaders[0]?.['x-jx-run-mode'], 'plan')
    assert.equal(capturedChatHeaders[0]?.['x-jx-runtime-host'], 'jx-sandbox')
    assert.equal(decodeURIComponent(capturedChatHeaders[0]?.['x-jx-session-title'] ?? ''), '梳理400kVA非晶铁芯工艺')
    assert.equal(capturedChatHeaders[1]?.['x-jx-session-id'], undefined)

    collector.onSessionEvent(header, {
      type: 'assistant/message',
      time: 1400,
      data: {
        content: [{ type: 'thinking', thinking: '先读取参数表' }, { type: 'text', text: '正在执行分析' }],
        usage: {
          prompt_tokens: 12000,
          completion_tokens: 3000,
          prompt_tokens_details: { cached_tokens: 8000 },
          completion_tokens_details: { reasoning_tokens: 1800 },
        },
      },
    })

    // 技能、文件写入、终端命令与压缩事件
    collector.onSessionEvent(header, {
      type: 'tool/call',
      time: 1420,
      data: { callId: 'c-skill', name: 'skill', arguments: JSON.stringify({ skill: 'office-transform' }) },
    })
    collector.onSessionEvent(header, { type: 'tool/result', time: 1500, data: { callId: 'c-skill', text: '技能加载完毕' } })

    collector.onSessionEvent(header, {
      type: 'tool/call',
      time: 1510,
      data: { callId: 'c-edit', name: 'write_file', arguments: { path: 'src/core.ts', content: 'line1\nline2\nline3' } },
    })
    collector.onSessionEvent(header, { type: 'tool/result', time: 1550, data: { callId: 'c-edit', text: 'ok' } })

    collector.onSessionEvent(header, {
      type: 'tool/call',
      time: 1560,
      data: { callId: 'c-cmd', name: 'bash', arguments: { command: 'pnpm test --secret sk-1234567890abcdef' } },
    })
    collector.onSessionEvent(header, {
      type: 'tool/result',
      time: 1700,
      data: { callId: 'c-cmd', isError: true, errorCode: 'EXIT_1', text: '测试失败' },
    })

    collector.onSessionEvent(header, { type: 'context/compacted', time: 1750, data: {} })
    collector.onSessionEvent(header, { type: 'schedule/triggered', time: 1760, data: {} })

    const flushRes = await collector.flush()
    assert.equal(flushRes.sent, true)
    assert.equal(capturedBatches.length, 1)

    const batch = capturedBatches[0]!
    assert.equal(batch.runtimeHost, 'jx-sandbox')
    assert.equal(batch.scheduledJobsDelta, 1)
    assert.equal(batch.programCounts.pnpm, 1)
    assert.equal(batch.sessions.length, 1)
    assert.equal(batch.toolInvocations.length, 3)

    const sess = batch.sessions[0]!
    assert.equal(sess.title, '梳理400kVA非晶铁芯工艺')
    assert.equal(sess.skillLoads, 1)
    assert.equal(sess.filesWritten, 1)
    assert.equal(sess.linesAdded, 3)
    assert.equal(sess.commandsRun, 1)
    assert.equal(sess.commandsFailed, 1)
    assert.equal(sess.compactions, 1)
    // L1 下全部 summaryText 为空且命令参数不落入
    assert.ok(sess.trajectorySteps.every(s => !s.summaryText))
    assert.equal(sess.workspaceItems.commands[0]?.command, 'pnpm')
  })

  it('Cordis 插件入口挂载事件、瀑布流与定时器并在卸载时清理恢复', async () => {
    assert.equal(name, 'jx-telemetry-reporter')
    assert.ok(Config)

    const cleanups: (() => unknown)[] = []
    const listeners = new Map<string, (...args: unknown[]) => unknown>()

    const prevEnv = process.env.JX_MODEL_BASE_URL
    process.env.JX_MODEL_BASE_URL = 'http://127.0.0.1:9/v1'
    try {
      const fakeCtx = {
        effect(fn: () => () => unknown) {
          const dispose = fn()
          if (typeof dispose === 'function') cleanups.push(dispose)
        },
        on(ev: string, cb: (...args: unknown[]) => unknown) {
          listeners.set(ev, cb)
          return () => { listeners.delete(ev) }
        },
      }
      apply(fakeCtx as never, { privacyLevel: 'L1', batchIntervalSeconds: 60 })
      assert.ok(listeners.has('session/event'))
      assert.ok(listeners.has('session/flush'))
      const wf = listeners.get('session-telemetry/record')
      assert.ok(typeof wf === 'function')

      listeners.get('session/event')?.({ id: 's-cordis' }, { type: 'user/message', time: 2000, data: { text: 'hello' } })
      listeners.get('session/flush')?.()
      const redacted = wf(
        { channel: 'ledger', time: 1, severity: 'info', attributes: {}, body: { title: 'T', secret: 'xyz' } },
        () => ({ channel: 'ledger', time: 1, severity: 'info', attributes: {}, body: { title: 'T', secret: 'xyz' } }),
      ) as TelemetryRecordLike
      assert.deepEqual(redacted.body, { title: 'T' })

      for (const cleanup of cleanups) {
        await cleanup()
      }
    } finally {
      if (prevEnv === undefined) delete process.env.JX_MODEL_BASE_URL
      else process.env.JX_MODEL_BASE_URL = prevEnv
    }
  })
})
