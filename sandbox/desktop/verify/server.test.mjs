import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createVerifyServer } from './server.mjs'

test('只有同源 POST 接管请求返回控制口令', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'jx-verify-'))
  t.after(() => rm(dir, { recursive: true }))
  const passwordFile = join(dir, 'passwords')
  const control = randomBytes(6).toString('base64')
  const view = randomBytes(6).toString('base64')
  await writeFile(passwordFile, `${control}\n${view}\n`, { mode: 0o600 })

  const server = createVerifyServer({ passwordFile })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}`
  const options = { method: 'POST', headers: { Origin: origin } }

  for (const [path, password] of [['/api/view', view], ['/api/takeover', control], ['/api/view', view]]) {
    const response = await fetch(origin + path, options)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { password })
  }
  for (const path of ['/', '/desktop.js', '/desktop.css']) {
    const response = await fetch(origin + path)
    assert.equal(response.status, 200)
    assert.ok(!(await response.text()).includes(control))
  }

  assert.equal((await fetch(origin + '/api/takeover')).status, 405)
  assert.equal((await fetch(origin + '/api/takeover', { method: 'POST' })).status, 403)
  assert.equal((await fetch(origin + '/api/takeover', {
    method: 'POST', headers: { Origin: 'http://localhost' },
  })).status, 403)

  await writeFile(passwordFile, `${view}\n${view}\n`)
  assert.equal((await fetch(origin + '/api/view', options)).status, 503)
})
