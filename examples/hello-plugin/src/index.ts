/**
 * @jx/hello-plugin 的宿主一半：跑在 DSH 的 Node 进程里，给页面提供交接记录的接口。
 *
 * 一个地址，两种方法（地址见 shared/protocol.ts 的 API）：
 *   - GET  /api/jx-hello-plugin/handovers  列出全部记录；
 *   - POST /api/jx-hello-plugin/handovers  新增一条，请求体是 JSON。
 * 用的是 DSH 的「精确路径 HTTP 路由」（ctx.connection.fetch.register）。这种路由自带登录校验：
 * 只有实例的主人能访问，没登录的请求到不了这里。为什么用这种写法、另外两种为什么现在不行，
 * 见 plugins/enterprise-workbench/README.md 的「宿主接口的三条路」。
 *
 * 改了这个文件要重启 DSH 才生效（浏览器一半重新构建、刷新页面就行）。
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import { createHandoverStore, InvalidHandoverError, parseNewHandover } from './host/store.ts'
import { API, ERROR_CODE, type ApiError, type HandoverList } from './shared/protocol.ts'

/** Cordis 插件名，和 cordis.patch.yml 里那一行的 id 一样。 */
export const name = 'jx-hello-plugin'

/** 要等 DSH 的连接服务就绪，才能注册接口。 */
export const inject = ['connection']

/** cordis.patch.yml 里这一行的 config 能写什么。 */
export interface Config {
  /** 内存里最多留多少条记录。 */
  maxItems: number
}

export const Config: z<Config> = z.object({
  maxItems: z.number().step(1).min(1).max(1000).default(50),
})

/** 回一段 JSON。接口的结果不该被缓存。 */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** 回一个「请求体不对」的错误。 */
function invalidInput(message: string): Response {
  const body: ApiError = { error: { code: ERROR_CODE.invalidInput, message } }
  return json(body, 400)
}

/**
 * DSH 加载插件时调用：在这里挂上接口。
 * @param ctx 插件上下文，带着 inject 里要的 connection 服务。
 * @param config 这一行的配置，已经按 Config 校验过、补好了缺省值。
 */
export function apply(ctx: Context, config: Config): void {
  const store = createHandoverStore({ maxItems: config.maxItems })

  // ctx.effect 登记一个副作用：插件被停用或卸载时，DSH 调用 register 返回的函数把接口撤掉。
  ctx.effect(() => ctx.connection.fetch.register({
    path: API.handovers,
    methods: ['GET', 'POST'],
    // buffered：请求体先整个收下来再交给我们，大小受 DSH 的上限约束。
    requestBody: 'buffered',
    fetch: async (request) => {
      if (request.method === 'GET') {
        const body: HandoverList = { items: store.list() }
        return json(body)
      }
      let payload: unknown
      try {
        payload = JSON.parse(await request.text())
      } catch {
        return invalidInput('请求体不是合法的 JSON')
      }
      try {
        return json(store.add(parseNewHandover(payload)), 201)
      } catch (error) {
        if (error instanceof InvalidHandoverError) return invalidInput(error.message)
        throw error
      }
    },
  }), 'jx-hello-plugin: handovers')
}
