#!/usr/bin/env node
// 在后台起一个常驻进程，让它脱离当前终端（新会话，关掉终端也不会被带走），输出写进日志文件，
// 进程号写进记录文件。记录的就是真正干活的那个进程（dotnet、node），不是中间的壳，停的时候按它核对再停。
//
// 用法：node launch.mjs <记录文件> <日志文件> <工作目录> -- <命令> [参数...]
// 环境变量原样交给子进程。只用 Node 自带模块。

import { spawn } from 'node:child_process'
import { closeSync, openSync, writeFileSync } from 'node:fs'

const [pidFile, logFile, cwd, separator, command, ...args] = process.argv.slice(2)
if (!pidFile || !logFile || !cwd || separator !== '--' || !command) {
  console.error('用法：launch.mjs <记录文件> <日志文件> <工作目录> -- <命令> [参数...]')
  process.exit(2)
}

const out = openSync(logFile, 'a', 0o600)
const child = spawn(command, args, { cwd, detached: true, stdio: ['ignore', out, out], env: process.env })
closeSync(out)
child.once('error', (error) => {
  console.error(`launch: 起不来 ${command}：${error.message}`)
  process.exit(1)
})
child.once('spawn', () => {
  writeFileSync(pidFile, `${child.pid}\n`, { mode: 0o600 })
  child.unref()
  process.exit(0)
})
