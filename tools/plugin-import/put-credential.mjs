#!/usr/bin/env node
// 凭据的替身：把一个令牌放进某个 DSH 实例的凭据库，让补丁里的 ${credential:<引用名>} 解析得到它。
// 以后由平台代取令牌；在那之前，本机试用和自动化验证用这个脚本。
//
// 用法：
//   node tools/plugin-import/put-credential.mjs --ref <引用名> --from-env <环境变量名> [--home <DSH_HOME>]
//   node tools/plugin-import/put-credential.mjs --ref <引用名> --unset [--home <DSH_HOME>]
//
// 令牌只从环境变量读，不接受命令行参数（命令行会进 shell 历史和进程列表），也不打印出来。
//
// 写到哪里、什么格式：DSH 的本地凭据库 @deepseek-ai/dsh-credentials-local 用 $DSH_HOME/.credentials.yaml，
// 带版本的 YAML（version: 1，令牌在 refs 下按引用名存），文件权限必须是 600，否则 DSH 拒绝加载。
// DSH 自己也往这个文件里写东西（比如 Web 端浏览器会话的签名密钥，在 records 下），所以这里只改 refs 下的一项，
// 其余原样保留；用的是 DSH 自己依赖的 yaml 包（它能保留注释和排版），并照 DSH 的做法先拿 <文件>.lock 写锁、
// 再写临时文件改名替换。DSH 在运行时也能直接用：它监视这个文件，改动约 0.1 秒后生效，
// 引用它的远程服务会用新值重连。
//
// 注意：凭据库里没有这个引用名时，DSH 会退到它启动时的环境变量（同名变量）和 .env 文件。
// 所以别用和引用名同名的环境变量把令牌交给 DSH 进程，不然「凭据库里没有」的情况试不出来。

import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
const REF = /^[A-Za-z_][A-Za-z0-9_]*$/

const USAGE = `用法：
  node tools/plugin-import/put-credential.mjs --ref <引用名> --from-env <环境变量名> [--home <DSH_HOME>]
  node tools/plugin-import/put-credential.mjs --ref <引用名> --unset [--home <DSH_HOME>]
--home 缺省取环境变量 DSH_HOME，再缺省是发行目录的 .dev/home。`

let lockHeld
function fail(message, code = 1) {
  if (lockHeld !== undefined) rmSync(lockHeld, { force: true })
  console.error(`put-credential: ${message}`)
  process.exit(code)
}

const argv = process.argv.slice(2)
const options = { ref: undefined, fromEnv: undefined, unset: false, home: process.env.DSH_HOME }
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i]
  if (arg === '--ref') options.ref = argv[++i]
  else if (arg === '--from-env') options.fromEnv = argv[++i]
  else if (arg === '--unset') options.unset = true
  else if (arg === '--home') options.home = argv[++i]
  else if (arg === '-h' || arg === '--help') { console.log(USAGE); process.exit(0) }
  else fail(`不认识的参数 ${arg}\n${USAGE}`, 2)
}
if (options.ref === undefined || !REF.test(options.ref)) fail(`--ref 要一个引用名（字母、数字、下划线，不以数字打头）\n${USAGE}`, 2)
if (options.unset === (options.fromEnv !== undefined)) fail(`--from-env 和 --unset 二选一\n${USAGE}`, 2)

const distDir = resolve(process.env.JX_DISTRIBUTION_DIR ?? join(REPO, 'distribution'))
const home = resolve(options.home ?? join(distDir, '.dev', 'home'))
if (home === join(homedir(), '.dsh')) fail(`拒绝写 ${home}：那是这台机器上用户自己那份 DSH 的状态`, 2)

let value
if (!options.unset) {
  value = process.env[options.fromEnv] ?? ''
  if (value === '') fail(`环境变量 ${options.fromEnv} 没设或是空的`, 2)
  if (/[\r\n]/.test(value)) fail(`环境变量 ${options.fromEnv} 的值里有换行，不像令牌`, 2)
}

// DSH 自己依赖的 yaml 包：从凭据库那个包的位置解析，版本和 DSH 读这个文件时用的一致。
let YAML
try {
  YAML = createRequire(join(distDir, 'node_modules', '@deepseek-ai', 'dsh-credentials-local', 'package.json'))('yaml')
} catch {
  fail(`在 ${distDir} 里找不到 DSH 的依赖。先在发行目录里 npm ci --ignore-scripts`, 2)
}

const file = join(home, '.credentials.yaml')
const lockPath = `${file}.lock`
mkdirSync(home, { recursive: true, mode: 0o700 })

/** 照 DSH（@deepseek-ai/dsh-atomic-write 的 withFileLock）的规矩拿写锁：wx 建 <文件>.lock，内容是进程号。 */
async function withLock(operation) {
  const deadline = Date.now() + 10_000
  let delay = 10
  for (;;) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600)
      lockHeld = lockPath
      writeSync(fd, `${process.pid}\n`)
      closeSync(fd)
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const holder = Number((existsSync(lockPath) ? readFileSync(lockPath, 'utf8') : '').trim())
      if (Number.isInteger(holder) && holder > 0 && holder !== process.pid && !alive(holder)) {
        rmSync(lockPath, { force: true }) // 拿锁的进程已经不在了
        continue
      }
      if (Date.now() >= deadline) fail(`等不到写锁 ${lockPath}`)
      await new Promise((done) => setTimeout(done, delay))
      delay = Math.min(delay * 2, 200)
    }
  }
  try {
    return operation()
  } finally {
    rmSync(lockPath, { force: true })
    lockHeld = undefined
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

await withLock(() => {
  let document
  if (existsSync(file)) {
    const mode = statSync(file).mode & 0o777
    if ((mode & 0o077) !== 0) fail(`${file} 的权限是 ${mode.toString(8)}，DSH 会拒绝加载。先 chmod 600 再试`)
    document = YAML.parseDocument(readFileSync(file, 'utf8'))
    if (document.errors.length > 0) fail(`${file} 不是合法的 YAML（${document.errors[0].code}），不去动它`)
    const version = document.get('version')
    const empty = document.contents === null
    if (!empty && version === undefined) fail(`${file} 是没有 version 的旧格式，先让 DSH 启动一次把它升级，再来写`)
    if (!empty && version !== 1) fail(`${file} 的 version 是 ${JSON.stringify(version)}，这个脚本只认 1`)
  } else {
    if (options.unset) {
      console.log(`put-credential: ${file} 不存在，${options.ref} 本来就没有。`)
      return
    }
    document = new YAML.Document({})
  }
  document.setIn(['version'], 1)
  if (options.unset) document.deleteIn(['refs', options.ref])
  else document.setIn(['refs', options.ref], value)

  // 写临时文件再改名：读的人要么看到旧文件，要么看到新文件。
  const temporary = `${file}.tmp-${process.pid}`
  const fd = openSync(temporary, 'wx', 0o600)
  try {
    writeSync(fd, String(document))
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temporary, file)
  console.log(options.unset
    ? `put-credential: 已从 ${file} 删掉 ${options.ref}。`
    : `put-credential: 已把 ${options.ref} 写进 ${file}（值取自环境变量 ${options.fromEnv}，${value.length} 个字符，不打印）。`)
})
