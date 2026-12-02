/**
 * @jx/dev-tasks 的宿主一半：跑在 DSH 的 Node 进程里，给「开发任务」页面提供读写任务文件的接口。
 *
 * 任务就是工作区仓库里 `pm/tasks/<编号>.md` 的文件，不另存数据。哪些仓库：DSH 工作区登记表
 * （`ctx.workspaceRegistry.list()`，dsh-workspace 公开的宿主服务）里的每个工作区，有 `pm/tasks/` 的就能管；
 * 插件配置里还可以另列目录（extraRepos），给没有登记成工作区的仓库用。
 *
 * 接口用 DSH 的「精确路径 HTTP 路由」（ctx.connection.fetch.register），自带登录校验，
 * 只有实例的主人能访问。地址见 shared/protocol.ts 的 API。
 *
 * 改了这个文件要重启 DSH 才生效。
 */
import { basename, isAbsolute, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import { createApi, type RepoCandidate } from './host/api.ts'
import { API } from './shared/protocol.ts'

/** Cordis 插件名，和 cordis.patch.yml 里那一行的 id 一样。 */
export const name = 'jx-dev-tasks'

/** 要等 DSH 的连接服务就绪才能注册接口；工作区登记表是可选的，见 apply 里的 ctx.inject。 */
export const inject = ['connection']

/** cordis.patch.yml 里这一行的 config 能写什么。 */
export interface Config {
  /** 页面没有记住署名时用的缺省署名（人名或代理名）。不填，页面第一次写入时请用户填。 */
  actor: string
  /** 另外要管的仓库目录（绝对路径），给没有登记成工作区的仓库用。 */
  extraRepos: string[]
}

export const Config: z<Config> = z.object({
  actor: z.string().max(64).default(''),
  extraRepos: z.array(z.string()).default([]),
})

/** 工作区登记表里我们用到的那一点：dsh-workspace 的 Workspace 实体有 id、path、title。 */
interface WorkspaceLike {
  readonly id: string
  readonly path: string
  readonly title: string
}

/** 工作区登记表里我们用到的方法。 */
interface WorkspaceRegistryLike {
  list(): readonly WorkspaceLike[]
}

/**
 * DSH 加载插件时调用：挂上五个接口。
 * @param ctx 插件上下文，带 connection 服务。
 * @param config 这一行的配置，已按 Config 校验过、补好了缺省值。
 */
export function apply(ctx: Context, config: Config): void {
  // 工作区登记表：DSH 的 Web 组合里有；没有时只用 extraRepos。
  let registry: WorkspaceRegistryLike | undefined
  ctx.inject(['workspaceRegistry'], (scope) => {
    registry = (scope as unknown as { workspaceRegistry: WorkspaceRegistryLike }).workspaceRegistry
    return () => { registry = undefined }
  })

  const extra: RepoCandidate[] = []
  const extraSeen = new Set<string>()
  for (const dir of config.extraRepos) {
    if (!isAbsolute(dir)) continue
    const normalized = resolve(dir)
    if (extraSeen.has(normalized)) continue
    extraSeen.add(normalized)
    extra.push({ key: `extra-${extra.length + 1}`, title: basename(normalized) || normalized, dir: normalized, isWorkspace: false })
  }

  const repos = (): RepoCandidate[] => {
    const fromRegistry = (registry?.list() ?? []).map(workspace => ({
      key: workspace.id, title: workspace.title || basename(workspace.path), dir: resolve(workspace.path), isWorkspace: true,
    }))
    const known = new Set(fromRegistry.map(item => item.dir))
    return [...fromRegistry, ...extra.filter(item => !known.has(item.dir))]
  }

  const api = createApi({
    repos,
    defaultActor: config.actor.trim(),
    onUnexpected: (where, error) => {
      ctx.logger.warn('jx-dev-tasks %s: %s', where, error instanceof Error ? error.message : String(error))
    },
  })

  const routes: { path: string; methods: string[]; fetch: (request: Request) => Promise<Response> }[] = [
    { path: API.repos, methods: ['GET'], fetch: api.repos },
    { path: API.list, methods: ['POST'], fetch: api.list },
    { path: API.task, methods: ['POST'], fetch: api.task },
    { path: API.change, methods: ['POST'], fetch: api.change },
    { path: API.create, methods: ['POST'], fetch: api.create },
  ]
  for (const route of routes) {
    ctx.effect(() => ctx.connection.fetch.register({
      path: route.path,
      methods: route.methods as ('GET' | 'POST')[],
      requestBody: 'buffered',
      fetch: route.fetch,
    }), `jx-dev-tasks: ${route.path}`)
  }
}
