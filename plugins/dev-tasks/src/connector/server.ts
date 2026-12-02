/**
 * 「开发任务」连接器的入口：一个走 stdio 的 MCP 服务，由 Agent 运行时按 .mcp.json 起成子进程。
 * 不监听任何端口，只和起它的进程经标准输入输出说话；只用 Node 自带模块，Node 直接跑这个 .ts 文件
 * （类型擦除，要 Node 22.18 以上；本仓库要求 Node 24）。
 *
 * 管哪些仓库：
 *   - 环境变量 JX_DEV_TASKS_REPOS：仓库目录的清单，用系统的路径分隔符隔开（macOS、Linux 是冒号，Windows 是分号）；
 *     目录里本身有分隔符时写成 JSON 数组（`["/a","/b"]`）。每个都要是绝对路径。导入器用 --env 写进补丁。
 *   - 没设时用当前目录（运行时起子进程时的工作目录），前提是它下面有 pm/tasks/。
 * 只动这些仓库里的 pm/tasks/<编号>.md；别的路径一概不碰。
 *
 * 一条消息一行（JSON-RPC 2.0），单条最长 1 MiB。标准错误输出只打自己写的短句，不打环境变量的值。
 */
import { existsSync, realpathSync } from 'node:fs'
import { basename, delimiter, isAbsolute, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { handleMessage } from './mcp.ts'
import { ToolRunner, type ConfiguredRepo } from './tools.ts'

/** 单条消息最长多少字节。 */
const MAX_LINE = 1024 * 1024

/**
 * 从环境变量和当前目录算出要管的仓库。
 * @param env 环境变量。
 * @param cwd 当前目录。
 * @returns 仓库清单和被跳过的条目数（不是绝对路径的、JSON 写错的）。
 */
export function configuredRepos(env: NodeJS.ProcessEnv, cwd: string): { repos: ConfiguredRepo[]; skipped: number } {
  const raw = env.JX_DEV_TASKS_REPOS
  let skipped = 0
  let dirs: string[]
  if (raw === undefined || raw.trim() === '') dirs = existsSync(join(cwd, 'pm', 'tasks')) ? [cwd] : []
  else if (raw.trim().startsWith('[')) {
    // JSON 数组：目录里有路径分隔符（冒号）时用这种写法。
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = undefined
    }
    if (Array.isArray(parsed)) {
      dirs = parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      skipped += parsed.length - dirs.length
    } else {
      dirs = []
      skipped += 1
    }
  } else dirs = raw.split(delimiter).map(item => item.trim()).filter(item => item !== '')
  const repos: ConfiguredRepo[] = []
  const used = new Set<string>()
  for (const dir of dirs) {
    if (!isAbsolute(dir)) {
      skipped += 1
      continue
    }
    const base = basename(resolve(dir)) || 'repo'
    let key = base
    for (let n = 2; used.has(key); n++) key = `${base}-${n}`
    used.add(key)
    repos.push({ key, dir: resolve(dir) })
  }
  return { repos, skipped }
}

/** 起服务：读标准输入的每一行，回到标准输出。 */
function main(): void {
  const { repos, skipped } = configuredRepos(process.env, process.cwd())
  if (skipped > 0) process.stderr.write(`jx-dev-tasks: 跳过了 ${skipped} 个不是绝对路径的仓库目录\n`)
  if (repos.length === 0) process.stderr.write('jx-dev-tasks: 没有配置仓库（JX_DEV_TASKS_REPOS），当前目录下也没有 pm/tasks/\n')
  const runner = new ToolRunner(repos, (error) => {
    process.stderr.write(`jx-dev-tasks: 意外的错误：${error instanceof Error ? error.name : 'unknown'}\n`)
  })
  const write = (reply: unknown): void => { process.stdout.write(`${JSON.stringify(reply)}\n`) }
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
  // 一条一条按顺序处理：写文件的工具不并发，免得同一个任务文件被两次改动交错。
  let queue = Promise.resolve()
  rl.on('line', (line) => {
    queue = queue.then(async () => {
      if (line.trim() === '') return
      if (Buffer.byteLength(line, 'utf8') > MAX_LINE) {
        write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } })
        return
      }
      let message: unknown
      try {
        message = JSON.parse(line)
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
        return
      }
      if (Array.isArray(message)) {
        const replies = []
        for (const item of message.slice(0, 50)) {
          const reply = await handleMessage(item, runner)
          if (reply !== undefined) replies.push(reply)
        }
        if (replies.length > 0) write(replies)
        return
      }
      const reply = await handleMessage(message, runner)
      if (reply !== undefined) write(reply)
    })
  })
  rl.on('close', () => { void queue.then(() => { process.exit(0) }) })
}

// 被测试 import 时不起服务；直接跑这个文件时才起。
/** 这个文件是不是被直接跑起来的（而不是被 import）。 */
function isEntry(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isEntry()) main()
