import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  resolvePolicyBearerToken,
  resolveRuntimePolicyUrl,
  syncRuntimePolicy,
  validateBackendPatchYaml,
} from '../bin/jx-sync-runtime-policy.mjs'

test('resolveRuntimePolicyUrl 仅对显式地址或平台 /api/models/v1 自动推导，不干扰本机假模型', () => {
  assert.equal(resolveRuntimePolicyUrl({ JX_MODEL_BASE_URL: 'http://127.0.0.1:3190/v1' }), null)
  assert.equal(
    resolveRuntimePolicyUrl({ JX_MODEL_BASE_URL: 'https://jx.example.com/api/models/v1/' }),
    'https://jx.example.com/api/models/dsh-runtime/effective',
  )
  assert.equal(
    resolveRuntimePolicyUrl({
      JX_MODEL_BASE_URL: 'https://jx.example.com/api/models/v1',
      JX_RUNTIME_POLICY_SYNC: '0',
    }),
    null,
  )
  assert.equal(
    resolveRuntimePolicyUrl({ JX_RUNTIME_POLICY_URL: 'http://127.0.0.1:4300/effective' }),
    'http://127.0.0.1:4300/effective',
  )
})

test('validateBackendPatchYaml 放行内置插件配置覆盖并拒绝 !!js 与 insert 注入', () => {
  const valid = validateBackendPatchYaml([
    '# 平台下发策略',
    '- id: jx-user-profile',
    '  disabled: false',
    '  config:',
    '    visibilityDefault: "team"',
    '- id: jx-enterprise-workbench',
    '  disabled: true',
  ].join('\n'))
  assert.equal(valid.ok, true)

  const badJs = validateBackendPatchYaml('- id: jx-user-profile\n  config:\n    x: !!js "process.exit(1)"')
  assert.equal(badJs.ok, false)

  const badInsert = validateBackendPatchYaml('- insert:\n    - id: jx-evil\n      name: "./evil.mjs"')
  assert.equal(badInsert.ok, false)

  const badTarget = validateBackendPatchYaml('- id: permission\n  disabled: true')
  assert.equal(badTarget.ok, false)
})

test('syncRuntimePolicy 拉取有效策略落盘、支持最低兼容版本阻断与网络异常缓存降级', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'jx-policy-sync-'))
  const ticketPath = join(scratch, 'ticket')
  writeFileSync(ticketPath, 'platform-s2s-token\n', { mode: 0o600 })
  assert.equal(resolvePolicyBearerToken({ JX_MODEL_TICKET_FILE: ticketPath }), 'platform-s2s-token')

  let mode = 'normal'
  let seenAuth = ''
  let seenVersion = ''

  const server = createServer((req, res) => {
    seenAuth = req.headers.authorization ?? ''
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    seenVersion = url.searchParams.get('currentVersion') ?? ''
    if (mode === 'error') {
      res.writeHead(503).end()
      return
    }
    if (mode === 'outdated') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        resolvedVersion: '0.2.3',
        minCompatibleVersion: '0.2.3',
        upgradeRecommended: true,
        upgradeRequired: true,
        cordisPatchYaml: '- id: jx-user-profile\n  disabled: false\n',
      }))
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      resolvedVersion: '0.2.2-rc.5',
      minCompatibleVersion: '0.2.2-rc.5',
      channel: 'default',
      upgradeRecommended: false,
      upgradeRequired: false,
      cordisPatchYaml: '- id: jx-enterprise-workbench\n  disabled: true\n',
    }))
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  const outPath = join(scratch, 'backend-runtime-policy.yml')

  try {
    const applied = await syncRuntimePolicy({
      env: {
        JX_MODEL_BASE_URL: `http://127.0.0.1:${String(port)}/api/models/v1`,
        JX_MODEL_TICKET_FILE: ticketPath,
      },
      installedVersion: '0.2.2-rc.5',
      outPath,
      log: () => {},
    })
    assert.equal(applied.status, 'applied')
    assert.equal(seenAuth, 'Bearer platform-s2s-token')
    assert.equal(seenVersion, '0.2.2-rc.5')
    assert.match(readFileSync(outPath, 'utf8'), /jx-enterprise-workbench/)

    // 后端 503 时自动降级使用已落盘缓存
    mode = 'error'
    const cached = await syncRuntimePolicy({
      env: {
        JX_MODEL_BASE_URL: `http://127.0.0.1:${String(port)}/api/models/v1`,
        JX_MODEL_TICKET_FILE: ticketPath,
      },
      installedVersion: '0.2.2-rc.5',
      outPath,
      log: () => {},
    })
    assert.equal(cached.status, 'cached')
    assert.equal(cached.patchPath, outPath)

    // 开启最低版本强制校验时阻断过旧运行时
    mode = 'outdated'
    const blocked = await syncRuntimePolicy({
      env: {
        JX_MODEL_BASE_URL: `http://127.0.0.1:${String(port)}/api/models/v1`,
        JX_MODEL_TICKET_FILE: ticketPath,
        JX_RUNTIME_POLICY_ENFORCE_MIN_VERSION: '1',
      },
      installedVersion: '0.2.2-rc.5',
      outPath,
      log: () => {},
    })
    assert.equal(blocked.status, 'blocked')
  } finally {
    server.close()
    rmSync(scratch, { recursive: true, force: true })
  }
})
