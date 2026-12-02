#!/usr/bin/env node
// 本机假授权服务器的命令行入口：读环境变量（和可选的 JSON 配置文件），起服务，把实际地址打在标准输出。
// 只用 Node 自带模块，只绑回环地址。说明见同目录的 README.md。
//
// 常用的环境变量（全部见 README）：
//   MOCK_OAUTH_HOST（默认 127.0.0.1，只能是回环地址）、MOCK_OAUTH_PORT（默认 3194；0 表示挑一个空闲端口）
//   MOCK_OAUTH_CLIENT_ID、MOCK_OAUTH_CLIENT_SECRET、MOCK_OAUTH_REDIRECT_URIS：预登记的一个客户端
//   MOCK_OAUTH_RS_ID、MOCK_OAUTH_RS_SECRET（、MOCK_OAUTH_RS_RESOURCE）：来内省令牌的一个受保护资源
//   MOCK_OAUTH_CONFIG：JSON 配置文件，可以登记多个客户端、受保护资源、假用户
//   MOCK_OAUTH_LOG（默认 <本目录>/.dev/requests.jsonl）：每个请求一行，只记指纹

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ConfigError, loadConfig } from './config.mjs'
import { startAuthorizationServer } from './authorization-server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const LOG_PATH = process.env.MOCK_OAUTH_LOG || join(HERE, '.dev', 'requests.jsonl')

let config
try {
  config = loadConfig(process.env, (path) => readFileSync(path, 'utf8'))
} catch (error) {
  if (!(error instanceof ConfigError)) throw error
  console.error(`[mock-oauth] 配置不对，不启动：${error.message}`)
  process.exit(2)
}
if (config.clients.size === 0) console.error('[mock-oauth] 提示：没有登记客户端，授权请求都会被拒。')

function log(entry) {
  try {
    mkdirSync(dirname(LOG_PATH), { recursive: true })
    appendFileSync(LOG_PATH, `${JSON.stringify(entry)}\n`)
  } catch (error) {
    console.error(`[mock-oauth] 写日志失败：${error.message}`)
  }
}

const server = await startAuthorizationServer(config, { log })
console.log(`[mock-oauth] 在 ${server.issuer} 上监听；元数据 ${server.issuer}/.well-known/oauth-authorization-server；`
  + `客户端 ${config.clients.size} 个、受保护资源 ${config.resourceServers.size} 个、假用户 ${config.users.map((user) => user.id).join('、')}；日志的位置见 README（MOCK_OAUTH_LOG）`)

const stop = () => {
  server.close().then(() => process.exit(0))
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
