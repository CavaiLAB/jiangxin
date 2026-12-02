/**
 * 不让模型碰只给界面调用的工具。两层：
 *
 * 1. 去掉：每个 agent 一个作用域，在里面用 tools.restrict({ deny }) 把这些工具从它的工具列表里拿掉。
 *    restrict 只认已经登记的名字，所以每次登记有变化（tools/change）都按 agent 重新算一遍。
 *    按 agent 串行：restrict 和撤销本身会同步触发 tools/change，重入时只记一个「还要再算」的标记，
 *    当前这一轮算完再算，所以同一个 agent 身上同一时刻只有一条收紧，不会叠两次。
 * 2. 拦截：全局 tools.guard 兜底，名单里的工具不管从哪个 agent 来一律拒绝。
 *
 * 名单由插件算（见 McpAppsService.hiddenToolNames）：目录里 visibility 没有 model 的工具，
 * 加上 DSH 已经登记、但这个插件的目录还没核对过的工具（目录跟上以前先不给模型）。
 */
import type { DshAgent } from './dsh-contracts.ts'
import { describeError } from './redact.ts'
import type { Logger } from './server-runtime.ts'

/** 一个 agent 的作用域：在里面收紧工具，用完撤销。 */
export interface AgentScope {
  restrict(deny: string[]): () => void
  dispose(): void | Promise<void>
}

export interface ModelToolGateDeps {
  /** 现在要从模型那里拿掉的工具（已经登记在 DSH 里的名字）。 */
  hiddenToolNames(): string[]
  /** 这次调用该不该拦。返回拒绝的理由，放行返回 undefined。 */
  denial(toolName: string): string | undefined
  /** 给一个 agent 建作用域。 */
  createScope(agent: DshAgent): AgentScope
  logger: Logger
}

interface AgentState {
  scope?: AgentScope
  release?: () => void
  applied: string
  running: boolean
  dirty: boolean
}

export class ModelToolGate {
  private readonly agents = new Map<DshAgent, AgentState>()
  /** 每个 agent 实际做过几次 restrict（测试用）。 */
  readonly restrictCount = new Map<DshAgent, number>()

  private readonly deps: ModelToolGateDeps

  constructor(deps: ModelToolGateDeps) {
    this.deps = deps
  }

  /** 全局 guard 用：拦不拦这次调用。 */
  check(toolName: string): string | undefined {
    return this.deps.denial(toolName)
  }

  addAgent(agent: DshAgent): void {
    if (!this.agents.has(agent)) this.agents.set(agent, { applied: '', running: false, dirty: false })
    this.reconcile(agent)
  }

  removeAgent(agent: DshAgent): void {
    const state = this.agents.get(agent)
    if (state === undefined) return
    this.agents.delete(agent)
    this.restrictCount.delete(agent)
    this.release(state)
    void Promise.resolve(state.scope?.dispose()).catch(() => undefined)
  }

  /** 名单或登记有变化：每个 agent 重新算。 */
  reconcileAll(): void {
    for (const agent of [...this.agents.keys()]) this.reconcile(agent)
  }

  /** 撤销全部收紧（插件卸载）。 */
  dispose(): void {
    for (const agent of [...this.agents.keys()]) this.removeAgent(agent)
  }

  /** 每个 agent 身上现在生效的名单（测试用）。 */
  appliedFor(agent: DshAgent): string[] {
    const applied = this.agents.get(agent)?.applied ?? ''
    return applied === '' ? [] : applied.split('\n')
  }

  private reconcile(agent: DshAgent): void {
    const state = this.agents.get(agent)
    if (state === undefined) return
    if (state.running) {
      state.dirty = true
      return
    }
    state.running = true
    try {
      // 每一轮最多再算几次：restrict 自己触发的 tools/change 只会让下一轮发现「没变」，不会无限转。
      for (let round = 0; round < 5; round += 1) {
        state.dirty = false
        const desired = [...new Set(this.deps.hiddenToolNames())].sort()
        const key = desired.join('\n')
        if (key !== state.applied) {
          // 先收紧新的、再撤销旧的：收紧取交集，中间没有一刻是不收紧的。
          const previous = state.release
          if (desired.length === 0) {
            state.release = undefined
            state.applied = ''
          } else {
            try {
              state.scope ??= this.deps.createScope(agent)
              state.release = state.scope.restrict(desired)
              state.applied = key
              this.restrictCount.set(agent, (this.restrictCount.get(agent) ?? 0) + 1)
            } catch (error) {
              // 典型情况：算名单到 restrict 之间某个工具被撤销了。旧的收紧留着，下一次 tools/change 再算。
              this.deps.logger.warn(`jx-mcp-apps：给 agent ${agent.id} 收紧工具列表没成：${describeError(error)}`)
            }
          }
          if (previous !== undefined && previous !== state.release) this.callRelease(previous)
        }
        if (!state.dirty) break
      }
    } finally {
      state.running = false
    }
  }

  private release(state: AgentState): void {
    const release = state.release
    state.release = undefined
    state.applied = ''
    if (release !== undefined) this.callRelease(release)
  }

  private callRelease(release: () => void): void {
    try {
      release()
    } catch (error) {
      this.deps.logger.warn(`jx-mcp-apps：撤销收紧时出错：${describeError(error)}`)
    }
  }
}
