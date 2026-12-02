// 假授权服务器的配置（config.mjs）：回环地址、回调地址、resource、scope 的校验，环境变量和配置文件的合并。
// 跑法：node --test tools/mock-oauth/test/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ConfigError, DEFAULTS, checkRedirectUri, isLoopbackHost, isScopeToken, loadConfig, resourceProblem, splitList } from '../config.mjs'

const noFile = () => { throw new Error('不该读文件') }

test('回环地址：localhost、127.x.x.x、::1 是；别的都不是', () => {
  for (const host of ['localhost', 'LOCALHOST', '127.0.0.1', '127.1.2.3', '::1', '[::1]']) assert.equal(isLoopbackHost(host), true, host)
  for (const host of ['0.0.0.0', '192.168.1.2', '128.0.0.1', 'example.com', '127.0.0.1.example.com', '', undefined]) assert.equal(isLoopbackHost(host), false, String(host))
})

test('回调地址：https 或回环地址上的 http；不带片段和用户信息', () => {
  for (const uri of ['https://platform.example.test/cb', 'http://127.0.0.1:9/callback', 'http://localhost:5173/cb?x=1', 'http://[::1]:8080/cb']) {
    assert.equal(checkRedirectUri(uri), uri, uri)
  }
  for (const uri of ['http://platform.example.test/cb', 'ftp://127.0.0.1/cb', 'https://x.test/cb#frag', 'https://x.test/cb#', 'https://user:pw@x.test/cb', 'not a url', '/relative']) {
    assert.throws(() => checkRedirectUri(uri), ConfigError, uri)
  }
})

test('resource：绝对的 http、https 地址，不带片段和用户信息', () => {
  assert.equal(resourceProblem('http://127.0.0.1:3193/mcp'), undefined)
  assert.equal(resourceProblem('https://mcp.example.test'), undefined)
  assert.match(resourceProblem('mcp.example.test'), /absolute/)
  assert.match(resourceProblem('urn:example:mcp'), /http or https/)
  assert.match(resourceProblem('https://mcp.example.test/mcp#x'), /fragment/)
  assert.match(resourceProblem('https://u@mcp.example.test/mcp'), /user information/)
})

test('scope 的一项：可见 ASCII，不带空格、引号、反斜杠', () => {
  assert.equal(isScopeToken('files:read'), true)
  for (const value of ['', 'a b', 'a"b', 'a\\b', '读', 'x'.repeat(129)]) assert.equal(isScopeToken(value), false, value)
  assert.deepEqual(splitList(' a, b  c,,'), ['a', 'b', 'c'])
})

test('缺省值：127.0.0.1:3194、两个假用户、时长；环境变量里的一个客户端和一个受保护资源', () => {
  const config = loadConfig({
    MOCK_OAUTH_CLIENT_ID: 'jx-platform', MOCK_OAUTH_CLIENT_SECRET: 's1', MOCK_OAUTH_REDIRECT_URIS: 'http://127.0.0.1:9/a, https://x.test/b',
    MOCK_OAUTH_RS_ID: 'mock-connector', MOCK_OAUTH_RS_SECRET: 's2', MOCK_OAUTH_RS_RESOURCE: 'http://127.0.0.1:3193/mcp',
  }, noFile)
  assert.equal(config.host, DEFAULTS.host)
  assert.equal(config.port, 3194)
  assert.equal(config.issuer, undefined)
  assert.deepEqual(config.users.map((user) => user.id), ['alice', 'bob'])
  assert.deepEqual([config.accessTokenTtl, config.refreshTokenTtl, config.codeTtl], [3600, 86400, 120])
  assert.deepEqual(config.clients.get('jx-platform').redirectUris, ['http://127.0.0.1:9/a', 'https://x.test/b'])
  assert.equal(config.clients.get('jx-platform').name, 'jx-platform')
  assert.equal(config.resourceServers.get('mock-connector').resource, 'http://127.0.0.1:3193/mcp')
  assert.deepEqual(config.resources, [])
  assert.deepEqual(config.scopes, [])
})

test('配置文件：多个客户端、受保护资源、假用户、允许的 resource、scope；环境变量的那一个加在后面', () => {
  const file = {
    clients: [{ id: 'a', secret: 'x', redirectUris: ['http://127.0.0.1:9/a'], name: '甲' }],
    resourceServers: [{ id: 'rs', secret: 'y' }],
    users: [{ id: 'carol', name: 'Carol' }, 'dave'],
    resources: ['http://127.0.0.1:3193/mcp'],
    scopes: ['mcp', 'offline_access'],
    accessTokenTtl: 5, port: 0,
  }
  const config = loadConfig({ MOCK_OAUTH_CONFIG: 'c.json', MOCK_OAUTH_CLIENT_ID: 'b', MOCK_OAUTH_CLIENT_SECRET: 'z', MOCK_OAUTH_REDIRECT_URIS: 'http://localhost:1/b' }, () => JSON.stringify(file))
  assert.deepEqual([...config.clients.keys()], ['a', 'b'])
  assert.equal(config.clients.get('a').name, '甲')
  assert.deepEqual(config.users, [{ id: 'carol', name: 'Carol' }, { id: 'dave', name: 'dave' }])
  assert.equal(config.resourceServers.get('rs').resource, undefined)
  assert.deepEqual(config.scopes, ['mcp', 'offline_access'])
  assert.equal(config.accessTokenTtl, 5)
  assert.equal(config.port, 0)
  const fromEnv = loadConfig({ MOCK_OAUTH_CONFIG: 'c.json', MOCK_OAUTH_USERS: 'erin', MOCK_OAUTH_ACCESS_TTL: '0.5', MOCK_OAUTH_PORT: '' }, () => JSON.stringify(file))
  assert.deepEqual(fromEnv.users.map((user) => user.id), ['erin'], '环境变量的假用户替换配置文件的')
  assert.equal(fromEnv.accessTokenTtl, 0.5)
  assert.equal(fromEnv.port, 0, '空串当没设，用配置文件的')
})

test('不合格的配置一律不启动：非回环地址、重名、没有密钥或回调地址、时长、端口、发行方、配置文件', () => {
  const bad = [
    { MOCK_OAUTH_HOST: '0.0.0.0' },
    { MOCK_OAUTH_CLIENT_ID: 'a', MOCK_OAUTH_CLIENT_SECRET: '', MOCK_OAUTH_REDIRECT_URIS: 'http://127.0.0.1:9/a' },
    { MOCK_OAUTH_CLIENT_ID: 'a', MOCK_OAUTH_CLIENT_SECRET: 'x' },
    { MOCK_OAUTH_CLIENT_ID: 'a', MOCK_OAUTH_CLIENT_SECRET: 'x', MOCK_OAUTH_REDIRECT_URIS: 'http://example.test/a' },
    { MOCK_OAUTH_CLIENT_ID: 'a:b', MOCK_OAUTH_CLIENT_SECRET: 'x', MOCK_OAUTH_REDIRECT_URIS: 'http://127.0.0.1:9/a' },
    { MOCK_OAUTH_CLIENT_ID: 'same', MOCK_OAUTH_CLIENT_SECRET: 'x', MOCK_OAUTH_REDIRECT_URIS: 'http://127.0.0.1:9/a', MOCK_OAUTH_RS_ID: 'same', MOCK_OAUTH_RS_SECRET: 'y' },
    { MOCK_OAUTH_RS_ID: 'rs', MOCK_OAUTH_RS_SECRET: 'y', MOCK_OAUTH_RS_RESOURCE: 'mcp' },
    { MOCK_OAUTH_USERS: 'a,a' },
    { MOCK_OAUTH_ACCESS_TTL: '0' },
    { MOCK_OAUTH_CODE_TTL: 'abc' },
    { MOCK_OAUTH_PORT: '70000' },
    { MOCK_OAUTH_ISSUER: 'http://127.0.0.1:3194/' },
    { MOCK_OAUTH_ISSUER: 'http://127.0.0.1:3194/tenant' },
    { MOCK_OAUTH_ISSUER: 'ftp://127.0.0.1' },
    { MOCK_OAUTH_RESOURCES: 'not-a-uri' },
    { MOCK_OAUTH_SCOPES: 'a"b' },
  ]
  for (const env of bad) assert.throws(() => loadConfig(env, noFile), ConfigError, JSON.stringify(env))
  assert.throws(() => loadConfig({ MOCK_OAUTH_CONFIG: 'x.json' }, () => '[1]'), ConfigError)
  assert.throws(() => loadConfig({ MOCK_OAUTH_CONFIG: 'x.json' }, () => { throw new Error('没有这个文件') }), ConfigError)
  assert.equal(loadConfig({ MOCK_OAUTH_ISSUER: 'http://localhost:3194' }, noFile).issuer, 'http://localhost:3194')
})
