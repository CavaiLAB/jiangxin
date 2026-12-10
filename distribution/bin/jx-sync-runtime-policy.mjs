#!/usr/bin/env node
// 启动前同步平台后端下发的 DSH 运行时版本与默认插件策略补丁。
//
// 触发条件（满足其一且 JX_RUNTIME_POLICY_SYNC !== '0'）：
//   1. 显式设置了 JX_RUNTIME_POLICY_URL（例如 https://jx.example.com/api/models/dsh-runtime/effective）；
//   2. JX_MODEL_BASE_URL 指向平台模型服务网关（路径以 /api/models/v1 结尾），自动推导同源的
//      /api/models/dsh-runtime/effective。本机假模型（http://127.0.0.1:3190/v1）与离线测试不命中此规则，
//      确保零外连基线与合成配置基线不受干扰。
//
// 安全防线：
//   - 服务端返回的 cordisPatchYaml 只允许按插件行 id 覆盖 disabled 与纯数据 config，
//     一旦出现 !!js 标签或顶层/嵌套 `- insert:` 指令即拒绝落盘，防止通过策略接口注入任意脚本或外部模块路径。
//   - 网络超时时默认降级复用上次已落盘的策略缓存（若存在），不阻塞工作区启动；
//     若设置 JX_RUNTIME_POLICY_ENFORCE_MIN_VERSION=1 且后端判定 upgradeRequired=true，则以退出码 3 阻止过旧运行时启动。

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 从环境变量推导运行时策略接口地址；不满足条件时返回 null。
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
export function resolveRuntimePolicyUrl(env) {
  if (env.JX_RUNTIME_POLICY_SYNC === '0') return null
  const explicit = env.JX_RUNTIME_POLICY_URL?.trim()
  if (explicit) return explicit

  const modelBase = env.JX_MODEL_BASE_URL?.trim()
  if (!modelBase) return null
  try {
    const parsed = new URL(modelBase)
    const cleanPath = parsed.pathname.replace(/\/+$/, '')
    if (!cleanPath.endsWith('/api/models/v1')) return null
    const prefix = cleanPath.slice(0, -'/v1'.length)
    parsed.pathname = `${prefix}/dsh-runtime/effective`
    parsed.search = ''
    return parsed.toString()
  } catch {
    return null
  }
}

/**
 * 解析调用平台策略接口所用的 Bearer 凭据。
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
export function resolvePolicyBearerToken(env) {
  const direct = env.JX_RUNTIME_POLICY_TOKEN?.trim() || env.JX_PLATFORM_TOKEN?.trim()
  if (direct) return direct

  const ticketFile = env.JX_MODEL_TICKET_FILE?.trim()
  if (ticketFile && existsSync(ticketFile)) {
    const ticket = readFileSync(ticketFile, 'utf8').trim()
    if (ticket) return ticket
  }

  const apiKey = env.JX_MODEL_API_KEY?.trim()
  if (apiKey && apiKey !== 'jx-local-mock-key-not-a-secret') return apiKey
  return null
}

/**
 * 校验后端下发的 Cordis YAML 补丁文本是否安全。
 * 拒绝任何 `!!js` 动态标签与 `insert:` 插件行插入指令，只允许改写预装插件的启停与配置。
 * @param {unknown} yamlText
 * @returns {{ ok: true, content: string } | { ok: false, reason: string }}
 */
export function validateBackendPatchYaml(yamlText) {
  if (typeof yamlText !== 'string') {
    return { ok: false, reason: 'cordisPatchYaml 不是字符串' }
  }
  const normalized = yamlText.replace(/\r\n/g, '\n').trim()
  if (normalized === '') {
    return { ok: true, content: '' }
  }
  if (/!!js\b/i.test(normalized)) {
    return { ok: false, reason: '拒绝包含 !!js 动态脚本标签的策略补丁' }
  }
  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    if (/^(-\s+)?insert\s*:/i.test(line)) {
      return { ok: false, reason: '拒绝包含 insert 插件注入指令的策略补丁' }
    }
    const idMatch = /^-\s+id:\s*['"]?([^'"\s]+)['"]?\s*$/.exec(line)
    if (idMatch !== null && !idMatch[1].startsWith('jx-')) {
      return { ok: false, reason: `策略补丁只允许调整 jx- 内置插件，拒绝目标行 ${idMatch[1]}` }
    }
  }
  return { ok: true, content: `${normalized}\n` }
}

/**
 * 拉取并落盘运行时策略补丁。
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   installedVersion: string,
 *   outPath: string,
 *   fetchImpl?: typeof fetch,
 *   log?: (msg: string) => void,
 * }} options
 * @returns {Promise<{ status: 'skipped' | 'applied' | 'cached' | 'empty' | 'blocked', patchPath?: string, message?: string }>}
 */
export async function syncRuntimePolicy(options) {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const log = options.log ?? ((msg) => console.error(`jx-sync-runtime-policy: ${msg}`))

  const baseUrl = resolveRuntimePolicyUrl(env)
  if (!baseUrl) return { status: 'skipped' }

  const token = resolvePolicyBearerToken(env)
  const timeoutMs = Math.max(500, Number(env.JX_RUNTIME_POLICY_TIMEOUT_MS || 2500) || 2500)
  const enforceMin = env.JX_RUNTIME_POLICY_ENFORCE_MIN_VERSION === '1'

  let requestUrl = baseUrl
  try {
    const u = new URL(baseUrl)
    if (options.installedVersion) u.searchParams.set('currentVersion', options.installedVersion)
    requestUrl = u.toString()
  } catch {
    return { status: 'skipped', message: '策略地址格式无效' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers = { accept: 'application/json' }
    if (token) headers.authorization = `Bearer ${token}`
    const response = await fetchImpl(requestUrl, { headers, signal: controller.signal })
    if (!response.ok) {
      log(`拉取平台策略返回 HTTP ${String(response.status)}，回退本地缓存或发行默认配置`)
      return existsSync(options.outPath)
        ? { status: 'cached', patchPath: options.outPath }
        : { status: 'skipped' }
    }

    const payload = await response.json()
    const resolvedVersion = typeof payload?.resolvedVersion === 'string' ? payload.resolvedVersion : ''
    const minVersion = typeof payload?.minCompatibleVersion === 'string' ? payload.minCompatibleVersion : ''

    if (payload?.upgradeRequired === true) {
      const msg = `当前 DSH 版本 ${options.installedVersion} 低于平台最低兼容版本 ${minVersion || '要求值'}（目标版本 ${resolvedVersion || '最新'}）`
      log(msg)
      if (enforceMin) return { status: 'blocked', message: msg }
    } else if (payload?.upgradeRecommended === true && resolvedVersion) {
      log(`平台目标 DSH 版本为 ${resolvedVersion}（当前 ${options.installedVersion}，渠道 ${String(payload?.channel ?? 'default')}）`)
    }

    const check = validateBackendPatchYaml(payload?.cordisPatchYaml ?? '')
    if (!check.ok) {
      log(`忽略不安全的后端策略补丁：${check.reason}`)
      return existsSync(options.outPath)
        ? { status: 'cached', patchPath: options.outPath }
        : { status: 'skipped' }
    }

    if (check.content === '') {
      return { status: 'empty' }
    }

    mkdirSync(dirname(options.outPath), { recursive: true })
    const tmpPath = `${options.outPath}.next`
    writeFileSync(tmpPath, check.content, { mode: 0o600 })
    renameSync(tmpPath, options.outPath)
    return { status: 'applied', patchPath: options.outPath }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    log(`拉取平台策略失败（${reason}），回退本地缓存或发行默认配置`)
    return existsSync(options.outPath)
      ? { status: 'cached', patchPath: options.outPath }
      : { status: 'skipped' }
  } finally {
    clearTimeout(timer)
  }
}

async function runCli() {
  const argv = process.argv.slice(2)
  let dist = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  let outPath = ''
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dist') dist = resolve(argv[++i] ?? '')
    else if (argv[i] === '--out') outPath = resolve(argv[++i] ?? '')
    else {
      console.error(`jx-sync-runtime-policy: 不认识的参数 ${argv[i]}`)
      process.exit(2)
    }
  }
  if (!outPath) {
    const dshHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(dist, '.dev', 'home')
    outPath = join(dshHome, 'backend-runtime-policy.yml')
  }
  let installedVersion = process.env.JX_DSH_VERSION ?? ''
  if (!installedVersion) {
    const dshPkg = join(dist, 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
    if (existsSync(dshPkg)) {
      installedVersion = JSON.parse(readFileSync(dshPkg, 'utf8')).version ?? ''
    }
  }
  const res = await syncRuntimePolicy({ installedVersion, outPath })
  if (res.status === 'blocked') process.exit(3)
  if ((res.status === 'applied' || res.status === 'cached') && res.patchPath) {
    process.stdout.write(`${res.patchPath}\n`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli()
}
