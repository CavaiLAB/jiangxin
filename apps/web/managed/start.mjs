import { networkInterfaces } from 'node:os'
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const publicUrl = new URL(process.env.JX_WORKSPACE_URL)
const tokenFile = '/run/instance/startup-token'
if (publicUrl.protocol !== 'https:') throw new Error('工作区的公开地址必须使用 HTTPS')
process.umask(0o077)
mkdirSync('/state/home/Documents', { recursive: true })
rmSync(tokenFile, { force: true })
const addresses = Object.values(networkInterfaces()).flat().filter(a => a?.family === 'IPv4' && !a.internal)
if (addresses.length !== 1) throw new Error('每个托管实例需要一个独占网络接口')
const child = spawn('/opt/jx/apps/web/start.sh', ['--public-url', publicUrl.href, '--trusted-host', publicUrl.hostname], {
  env: { ...process.env, HOME: '/state/home', NARB_NATIVE_CACHE_DIR: '/state/native', DSH_HOME: '/state/dsh', DSH_AGENTS_HOME: '/state/agents', JX_WORKSPACE: '/state/workspace',
    JX_EXTRA_PATCHES: '/opt/jx/distribution/managed/host.yml:/opt/jx/distribution/managed/presets.yml', JX_WEB_HOST: addresses[0].address },
  stdio: ['ignore', 'pipe', 'pipe'],
})
// 启动令牌只交给门户。实例日志可能含认证 URL，在线宿主仅记录生命周期。
for (const stream of [child.stdout, child.stderr]) {
  createInterface({ input: stream }).on('line', line => {
    const match = line.match(/dsh web:\s+(https:\/\/\S+)/)
    if (!match) return
    const url = new URL(match[1])
    const token = url.searchParams.get('token')
    if (!token || url.origin !== publicUrl.origin) return
    writeFileSync(tokenFile + '.next', token, { mode: 0o600 })
    chmodSync(tokenFile + '.next', 0o640)
    renameSync(tokenFile + '.next', tokenFile)
    console.log('工作区实例已就绪')
  })
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal))
child.on('exit', code => { process.exitCode = code ?? 1 })
