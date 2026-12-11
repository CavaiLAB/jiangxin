import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import {
  redactTelemetryRecord,
  TelemetryReporterCollector,
  type PrivacyLevel,
  type SessionEventLike,
  type SessionHeaderLike,
  type TelemetryRecordLike,
} from './host/collector.ts'

export const name = 'jx-telemetry-reporter'

export interface Config {
  privacyLevel: PrivacyLevel
  batchIntervalSeconds: number
}

export const Config: z<Config> = z.object({
  privacyLevel: z.union([z.const('L1'), z.const('L2'), z.const('L3'), z.const('disabled')]).default('L1'),
  batchIntervalSeconds: z.number().min(3).max(300).default(15),
})

interface SessionObjectLike {
  id: string
  cwd?: string
  parentId?: string
  createdAt?: number
  header?: SessionHeaderLike
}

function toHeader(session: unknown): SessionHeaderLike | null {
  if (typeof session !== 'object' || session === null) return null
  const s = session as SessionObjectLike
  if (s.header && typeof s.header.id === 'string') return s.header
  if (typeof s.id === 'string') {
    return { id: s.id, cwd: s.cwd, parentId: s.parentId, createdAt: s.createdAt }
  }
  return null
}

export function apply(ctx: Context, config: Config): void {
  const collector = new TelemetryReporterCollector({
    privacyLevel: config.privacyLevel,
  })

  const bus = ctx as unknown as {
    on(event: string, listener: (...args: unknown[]) => unknown): () => void
  }

  ctx.effect(() => bus.on('session-telemetry/record', (rawRecord, rawNext) => {
    const next = typeof rawNext === 'function' ? (rawNext as () => TelemetryRecordLike) : null
    const downstream = next ? next() : (rawRecord as TelemetryRecordLike)
    return redactTelemetryRecord(downstream, collector.getPrivacyLevel())
  }), 'jx-telemetry-reporter: redaction waterfall')

  ctx.effect(() => bus.on('session/event', (session, event) => {
    const header = toHeader(session)
    if (header && typeof event === 'object' && event !== null && 'type' in event) {
      collector.onSessionEvent(header, event as SessionEventLike)
    }
  }), 'jx-telemetry-reporter: session event listener')

  ctx.effect(() => bus.on('session/flush', () => {
    void collector.flush()
  }), 'jx-telemetry-reporter: session flush listener')

  ctx.effect(() => {
    const originalFetch = globalThis.fetch
    if (typeof originalFetch === 'function') {
      const decorated = collector.createFetchDecorator(originalFetch)
      if (decorated !== originalFetch) {
        globalThis.fetch = decorated
        return () => {
          if (globalThis.fetch === decorated) {
            globalThis.fetch = originalFetch
          }
        }
      }
    }
    return () => {}
  }, 'jx-telemetry-reporter: gateway correlation headers')

  ctx.effect(() => {
    const intervalMs = Math.max(3, config.batchIntervalSeconds) * 1000
    const timer = setInterval(() => {
      void collector.flush()
    }, intervalMs)
    timer.unref?.()
    return async () => {
      clearInterval(timer)
      await collector.flush()
    }
  }, 'jx-telemetry-reporter: batch flush timer')
}
