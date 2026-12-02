/** 外部域名的校验、交集和 CSP 响应头；工具名；目录。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildServerCatalog, isAppCallable, toolUiInfo } from '../src/host/catalog.ts'
import { buildCspHeader, intersectCsp, normalizeOrigin, parseUiResourceMeta, validateAllowlist, type DomainAllowlist } from '../src/host/domains.ts'
import { isAmbiguousToolName, isManageableServerName, publicToolName } from '../src/host/tool-names.ts'
import { emptyCsp } from '../src/shared/mcp-apps.ts'
import { TOOLS } from './helpers.ts'

const allow = (domains: string[], frameDomains: string[] = [], baseUriDomains: string[] = []): DomainAllowlist => ({ domains, frameDomains, baseUriDomains })
const POLICY = { appToolAllow: ['plain'], appToolDeny: ['denied_tool'], maxViewResources: 32 }

test('域名规范化：只认 协议://主机[:端口]，拒绝能拼出别的 CSP 指令的写法', () => {
  assert.equal(normalizeOrigin('https://esm.sh/'), 'https://esm.sh')
  assert.equal(normalizeOrigin('HTTPS://ESM.SH'), 'https://esm.sh')
  assert.equal(normalizeOrigin('wss://ws.example.com:8443'), 'wss://ws.example.com:8443')
  assert.equal(normalizeOrigin('https://*.example.com'), 'https://*.example.com')
  for (const bad of [
    "https://esm.sh 'unsafe-eval'", 'https://esm.sh; script-src *', 'https://esm.sh,https://evil.test', '*', "'self'",
    'data:', 'javascript:alert(1)', 'https://esm.sh/path', 'https://esm.sh?q', 'https://user@esm.sh', 'https://esm.sh:0',
    'https://esm.sh:65536', 'https://**.esm.sh', 'https://esm.sh\nscript-src *', '', 42, null,
  ]) {
    assert.equal(normalizeOrigin(bad), undefined, String(bad))
  }
})

test('读 _meta.ui：不合格的声明丢掉并记下来，权限名只记不给', () => {
  const meta = parseUiResourceMeta({
    ui: {
      csp: { resourceDomains: ['https://cdn.test', 'javascript:alert(1)', 'https://cdn.test/'], connectDomains: 'https://x.test', frameDomains: ['https://f.test'] },
      prefersBorder: true,
      permissions: { camera: {}, 'bad key!': {} },
    },
  })
  assert.deepEqual(meta.csp.resourceDomains, ['https://cdn.test'])
  assert.deepEqual(meta.csp.connectDomains, [])
  assert.deepEqual(meta.csp.frameDomains, ['https://f.test'])
  assert.deepEqual(meta.invalid, ['connectDomains: 不是数组', 'resourceDomains: javascript:alert(1)'])
  assert.equal(meta.prefersBorder, true)
  assert.deepEqual(meta.permissions, ['camera'])
  assert.deepEqual(parseUiResourceMeta(undefined), { csp: emptyCsp(), invalid: [], permissions: [] })
})

test('交集：名单为空时什么都不放开，声明了的都算缺的', () => {
  const declared = { ...emptyCsp(), resourceDomains: ['https://esm.sh'], connectDomains: ['https://esm.sh', 'https://api.test'] }
  const none = intersectCsp(declared, allow([]))
  assert.deepEqual(none.effective, emptyCsp())
  assert.deepEqual(none.missing, ['https://api.test', 'https://esm.sh'])
  const some = intersectCsp(declared, allow(['https://esm.sh']))
  assert.deepEqual(some.effective.resourceDomains, ['https://esm.sh'])
  assert.deepEqual(some.effective.connectDomains, ['https://esm.sh'])
  assert.deepEqual(some.missing, ['https://api.test'])
  // 不做通配展开：名单里的 *.example.com 只放开同样写了 *.example.com 的声明。
  assert.deepEqual(intersectCsp({ ...emptyCsp(), connectDomains: ['https://a.example.com'] }, allow(['https://*.example.com'])).missing, ['https://a.example.com'])
})

test('交集按类别：allowedDomains 只管资源和连接，frame、base-uri 要各自的名单才放开', () => {
  const declared = { ...emptyCsp(), resourceDomains: ['https://cdn.test'], frameDomains: ['https://embed.test'], baseUriDomains: ['https://base.test'] }
  const onlyDomains = intersectCsp(declared, allow(['https://cdn.test', 'https://embed.test', 'https://base.test']))
  assert.deepEqual(onlyDomains.effective, { ...emptyCsp(), resourceDomains: ['https://cdn.test'] })
  assert.deepEqual(onlyDomains.missing, ['https://base.test', 'https://embed.test'])
  const all = intersectCsp(declared, allow(['https://cdn.test'], ['https://embed.test'], ['https://base.test']))
  assert.deepEqual(all.effective, declared)
  assert.deepEqual(all.missing, [])
  const header = buildCspHeader(all.effective)
  assert.match(header, /frame-src https:\/\/embed\.test/)
  assert.match(header, /base-uri https:\/\/base\.test/)
  assert.match(buildCspHeader(onlyDomains.effective), /frame-src 'none'.*base-uri 'none'/)
})

test('CSP 响应头：sandbox 打头、缺省 none、从不写 self，空名单时外部来源一个都没有', () => {
  const empty = buildCspHeader(emptyCsp())
  assert.match(empty, /^sandbox allow-scripts; default-src 'none'; /)
  assert.doesNotMatch(empty, /'self'/)
  assert.match(empty, /connect-src 'none'/)
  assert.match(empty, /frame-src 'none'/)
  assert.match(empty, /base-uri 'none'/)
  assert.match(empty, /form-action 'none'/)
  assert.match(empty, /object-src 'none'/)
  assert.doesNotMatch(empty, /https?:/)
  const allowed = buildCspHeader({ ...emptyCsp(), resourceDomains: ['https://esm.sh'], connectDomains: ['https://esm.sh'] })
  assert.match(allowed, /script-src 'unsafe-inline' https:\/\/esm\.sh/)
  assert.match(allowed, /connect-src https:\/\/esm\.sh/)
  assert.match(allowed, /img-src data: blob: https:\/\/esm\.sh/)
  assert.doesNotMatch(allowed, /'unsafe-eval'/)
})

test('允许名单写错时插件起不来，错误里列出是哪几条', () => {
  assert.deepEqual(validateAllowlist(['https://esm.sh/', 'https://esm.sh']), ['https://esm.sh'])
  assert.throws(() => validateAllowlist(['https://esm.sh/x', '*']), /allowedDomains 里这些写法不合格.*"https:\/\/esm\.sh\/x"、"\*"/)
  assert.throws(() => validateAllowlist(['https://a.test\nscript-src *'], 'allowedFrameDomains'), /allowedFrameDomains 里这些写法不合格.*\\n/)
})

test('工具名：和 DSH 的算法一致（干净的直接拼，要替换或截断的接哈希）', () => {
  assert.equal(publicToolName('excalidraw', 'create_view'), 'mcp__excalidraw__create_view')
  const dotted = publicToolName('svc', 'a.b')
  assert.match(dotted, /^mcp__svc__a_b_[0-9a-f]{12}$/)
  const long = publicToolName('server', 'x'.repeat(80))
  assert.equal(long.length, 64)
  assert.notEqual(publicToolName('server', 'x'.repeat(80)), publicToolName('server', `${'x'.repeat(79)}y`))
})

test('界面信息：两种写法的界面地址，visibility 没声明时两边都给（记下没声明），空数组谁都不给', () => {
  assert.deepEqual(toolUiInfo({ name: 'a', _meta: { ui: { resourceUri: 'ui://a/x.html' } } }), { resourceUri: 'ui://a/x.html', visibility: ['model', 'app'], declared: false })
  assert.deepEqual(toolUiInfo({ name: 'a', _meta: { 'ui/resourceUri': 'ui://a/y.html' } }), { resourceUri: 'ui://a/y.html', visibility: ['model', 'app'], declared: false })
  assert.deepEqual(toolUiInfo({ name: 'a', _meta: { ui: { resourceUri: 'https://evil.test/x.html' } } }), { visibility: ['model', 'app'], declared: false })
  assert.deepEqual(toolUiInfo({ name: 'a', _meta: { ui: { visibility: [] } } }), { visibility: [], declared: true })
  assert.deepEqual(toolUiInfo({ name: 'a', _meta: { ui: { visibility: ['app', 'bogus', 'app'] } } }), { visibility: ['app'], declared: true })
  assert.deepEqual(toolUiInfo({ name: 'a', _meta: { ui: { visibility: 'app' } } }), { visibility: ['model', 'app'], declared: false })
})

test('界面能调哪些工具：比规范的缺省严——只给界面的放行，同时给模型的和没声明的要点名，禁止名单最优先', () => {
  const policy = { appToolAllow: ['undeclared_ok', 'model_only', 'both_ok', 'both_denied'], appToolDeny: ['both_denied', 'app_denied'] }
  const declared = (...visibility: Array<'model' | 'app'>) => ({ visibility, declared: true })
  const undeclared = { visibility: ['model', 'app'] as Array<'model' | 'app'>, declared: false }
  assert.equal(isAppCallable('app_tool', declared('app'), policy), true, '声明成只给界面：不用点名')
  assert.equal(isAppCallable('both', declared('model', 'app'), policy), false, '同时给模型和界面、没点名：不放行（界面代调不过审批）')
  assert.equal(isAppCallable('both_ok', declared('model', 'app'), policy), true, '同时给模型和界面、点了名：放行')
  assert.equal(isAppCallable('nobody', declared(), policy), false, '声明了空数组：谁都不给')
  assert.equal(isAppCallable('undeclared', undeclared, policy), false, '没声明、没点名：不放行（规范的缺省会放行）')
  assert.equal(isAppCallable('undeclared_ok', undeclared, policy), true, '没声明、点了名：放行')
  assert.equal(isAppCallable('model_only', declared('model'), policy), false, '声明了只给模型：点名也改不了')
  assert.equal(isAppCallable('app_denied', declared('app'), policy), false, '禁止名单最优先')
  assert.equal(isAppCallable('both_denied', undeclared, policy), false, '点名又禁止：禁止优先')
})

test('目录：带界面又给模型的才算界面；只给界面的从模型那里拿掉；界面能调的按声明和两个名单定', () => {
  const catalog = buildServerCatalog('t', TOOLS, POLICY)
  assert.deepEqual([...catalog.views.keys()], ['mcp__t__show', 'mcp__t__legacy'])
  assert.deepEqual([...catalog.resourceUris], ['ui://t/app.html', 'ui://t/legacy.html'])
  assert.deepEqual([...catalog.modelHidden].sort(), ['mcp__t__app_only', 'mcp__t__app_only_view', 'mcp__t__denied_tool'])
  assert.deepEqual([...catalog.appCallable].sort(), ['app_only', 'app_only_view', 'plain'])
  assert.equal(catalog.listed.size, TOOLS.length)
  assert.deepEqual(catalog.views.get('mcp__t__show')?.toolInfo, {
    name: 'show', title: '显示', description: '带界面', inputSchema: { type: 'object', properties: { a: { type: 'string' } } },
  })
  assert.deepEqual(catalog.views.get('mcp__t__legacy')?.toolInfo.inputSchema, { type: 'object' })
  assert.deepEqual(catalog.ambiguous, [])
  assert.deepEqual(catalog.overLimit, [])
})

test('工具名的归属：受管的服务名不许有连着的两个下划线、不许以下划线结尾；前缀后面以下划线开头或含连着的两个下划线算有歧义', () => {
  for (const name of ['t', 'excalidraw', 'mock-connector', 'a_b', '_a']) assert.equal(isManageableServerName(name), true, name)
  for (const name of ['t__x', 'a__', 'a_', '__']) assert.equal(isManageableServerName(name), false, name)
  assert.equal(isAmbiguousToolName('t', 'mcp__t__show'), false)
  assert.equal(isAmbiguousToolName('t', 'mcp__t__a_b'), false)
  assert.equal(isAmbiguousToolName('t', 'mcp__t__x__y'), true, '也可能是服务 t__x 的工具 y')
  assert.equal(isAmbiguousToolName('t', 'mcp__t___y'), true, '也可能是服务 t_ 的工具 y')
  // 要接哈希的名字：截断的地方正好是下划线时也会出现连着的两个下划线，同样算有歧义。
  assert.equal(isAmbiguousToolName('t', publicToolName('t', 'a.b')), false)
})

test('目录：名字有歧义的带界面工具不当界面用；界面资源超过上限的也不当界面用', () => {
  const tools = [
    { name: 'x__y', _meta: { ui: { resourceUri: 'ui://t/a.html' } } },
    { name: '_z', _meta: { ui: { resourceUri: 'ui://t/a.html' } } },
    { name: 'one', _meta: { ui: { resourceUri: 'ui://t/1.html' } } },
    { name: 'two', _meta: { ui: { resourceUri: 'ui://t/2.html' } } },
    { name: 'one_again', _meta: { ui: { resourceUri: 'ui://t/1.html' } } },
  ]
  const catalog = buildServerCatalog('t', tools, { ...POLICY, maxViewResources: 1 })
  assert.deepEqual([...catalog.views.keys()], ['mcp__t__one', 'mcp__t__one_again'])
  assert.deepEqual(catalog.ambiguous, ['mcp__t__x__y', 'mcp__t___z'])
  assert.deepEqual(catalog.overLimit, ['mcp__t__two'])
  assert.deepEqual([...catalog.resourceUris], ['ui://t/1.html'])
  assert.equal(catalog.listedPublic.has('mcp__t__x__y'), true, '仍然列在目录里（决定要不要从模型那里拿掉时用）')
})
