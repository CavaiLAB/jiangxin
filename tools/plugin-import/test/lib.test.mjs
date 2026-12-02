// 插件导入器的单元测试：front matter 解析、读插件、规划、渲染补丁、报告、复制技能。
// 发行目录装了依赖时，另外拿 DSH 自己用的 yaml 包对照解析结果和生成的补丁；没装就跳过这几条。
// 跑法：node --test tools/plugin-import/test/
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DSH_BUNDLED_SKILLS, MCP_APPS_ROW_ID, buildReport, commentText, copySkills, expectedPatch, loadDshYaml, normalizeOrigin, parseFrontMatter,
  planImport, q, readMcpAppsPackage, readPlugin, renderPatch, shown, verifyPatch,
} from '../lib.mjs'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** DSH 解析 SKILL.md 和配置时用的 yaml 包；发行目录没装依赖时是 undefined。 */
const YAML = (() => {
  try {
    return createRequire(join(REPO, 'distribution', 'node_modules', '@deepseek-ai', 'dsh-skill-filesystem', 'package.json'))('yaml')
  } catch {
    return undefined
  }
})()
const needsYaml = YAML === undefined ? '发行目录没装依赖（cd distribution && npm ci --ignore-scripts）' : false
/** DSH 读补丁用的解析器（js-yaml 加 !!js 标签）；发行目录没装依赖时是 undefined。 */
const DSH_YAML = (() => {
  try {
    return loadDshYaml()
  } catch {
    return undefined
  }
})()
const needsDshYaml = DSH_YAML === undefined ? '发行目录没装依赖（cd distribution && npm ci --ignore-scripts）' : false

let scratch
before(() => { scratch = mkdtempSync(join(tmpdir(), 'jx-plugin-import-')) })
after(() => rmSync(scratch, { recursive: true, force: true }))

let counter = 0
/** 在临时目录里按 { 相对路径: 内容 } 建一个插件目录；内容是对象时写成 JSON。 */
function makePlugin(files) {
  const dir = join(scratch, `plugin-${(counter += 1)}`)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), typeof content === 'string' ? content : JSON.stringify(content, null, 2))
  }
  mkdirSync(dir, { recursive: true })
  return dir
}

const MANIFEST = { name: 'demo', displayName: '演示', version: '0.1.0', description: '演示插件', author: { name: '演示作者' }, license: 'MIT' }
const skillFile = (name, extra = '') => `---\nname: ${name}\ndescription: 演示用的技能\n${extra}---\n\n# 正文\n`
const fm = (yaml) => parseFrontMatter(`---\n${yaml}\n---\n正文\n`)

describe('parseFrontMatter', () => {
  test('读出键、值和正文', () => {
    const parsed = parseFrontMatter('---\nname: demo\ndescription: 你好\n---\n# 标题\n正文\n')
    assert.deepEqual(parsed.data, { name: 'demo', description: '你好' })
    assert.deepEqual(parsed.keys, ['name', 'description'])
    assert.equal(parsed.body, '# 标题\n正文\n')
  })

  test('CRLF 换行也认', () => {
    assert.deepEqual(parseFrontMatter('---\r\nname: demo\r\ndescription: 你好\r\n---\r\n正文').data, { name: 'demo', description: '你好' })
  })

  test('DSH 认不出 front matter 的写法都报错', () => {
    assert.match(parseFrontMatter('\uFEFF---\nname: a\n---\n').error, /BOM/)
    assert.match(parseFrontMatter('# 标题\n---\nname: a\n---\n').error, /第一行必须正好是 ---/)
    assert.match(parseFrontMatter('--- \nname: a\n---\n').error, /第一行必须正好是 ---/)
    assert.match(parseFrontMatter('---\nname: a\n').error, /收尾/)
    assert.match(parseFrontMatter('---\n---\n正文').error, /空的/)
  })

  test('普通标量按 YAML 1.2 核心规则定类型', () => {
    assert.deepEqual(fm('a: true\nb: 123\nc: null\nd: ~\ne:\nf: yes\ng: 0x1f\nh: 1.5\nj: off').data, {
      a: true, b: 123, c: null, d: null, e: null, f: 'yes', g: 31, h: 1.5, j: 'off',
    })
  })

  test('普通标量：跨行折成空格，空格加 # 以后是注释，冒号不加空格没事', () => {
    assert.equal(fm('description: 第一行\n  第二行\n\n  第三行').data.description, '第一行 第二行\n第三行')
    assert.deepEqual(fm('a: 你好 # 注释\nb: C#语言\nc: 时间12:30\nd: 见 https://example.com/a').data, {
      a: '你好', b: 'C#语言', c: '时间12:30', d: '见 https://example.com/a',
    })
  })

  test('普通标量里有「冒号加空格」或以冒号结尾：YAML 读不了，报错', () => {
    assert.match(fm('description: 用法: 看这里').error, /冒号加空格/)
    assert.match(fm('description: 注意:').error, /冒号加空格/)
    assert.match(fm('description: 第一行\n  第二行: 有冒号').error, /冒号加空格/)
  })

  test('引号、块标量、流式写法、下一层', () => {
    assert.equal(fm("d: 'it''s 冒号: 也行'").data.d, "it's 冒号: 也行")
    assert.equal(fm('d: "a\\tb\\u4e2d\\n"').data.d, 'a\tb中\n')
    assert.equal(fm('d: "第一行\n  第二行\n\n  第三行"').data.d, '第一行 第二行\n第三行')
    assert.deepEqual(fm('d: |\n  a\n  b\n\nnext: x').data, { d: 'a\nb\n', next: 'x' })
    assert.equal(fm('d: |-\n  a\n  b\n').data.d, 'a\nb')
    assert.equal(fm('d: >\n  a\n  b\n\n  c\n    d\n  e\n').data.d, 'a b\nc\n  d\ne\n')
    assert.deepEqual(fm('tags: [a, "b, c", 3]\nmeta: {a: 1, b: x}').data, { tags: ['a', 'b, c', 3], meta: { a: 1, b: 'x' } })
    assert.deepEqual(fm('metadata:\n  owner: x\ntags:\n- a\n- b\nname: z').data, { metadata: { owner: 'x' }, tags: ['a', 'b'], name: 'z' })
  })

  test('超出子集的写法报「读不懂」', () => {
    assert.match(fm('name: a\nname: b').error, /出现了两次/)
    assert.match(fm('name: a\n\tdescription: b').error, /制表符/)
    assert.match(fm('name: &x a').error, /锚点/)
    assert.match(fm('- a').error, /不能是列表/)
    assert.match(fm('d: "没有收尾').error, /没有收尾/)
  })
})

describe('和 DSH 用的 yaml 包对照', { skip: needsYaml }, () => {
  // 导入器接受的写法：解析结果必须和 DSH 一模一样。
  const accepted = {
    基本: 'name: a\ndescription: 你好',
    类型: 'a: true\nb: 123\nc: null\nd: ~\ne:\nf: yes\ng: 0x1f\nh: 1.5\ni: .inf\nj: off\nk: 0o17\nl: 1e3\nm: +12',
    跨行普通标量: 'description: 第一行\n  第二行\n\n  第三行',
    注释和井号: 'description: 你好 # 注释\nb: C#语言',
    不带空格的冒号: 'description: 时间12:30\nurl: 见 https://example.com/a',
    单引号: "description: 'it''s 冒号: 也行'",
    双引号转义: 'description: "a\\tb\\u4e2d\\n"',
    跨行双引号: 'description: "第一行\n  第二行\n\n  第三行"',
    跨行单引号: "description: '第一行\n  第二行'",
    保留换行块: 'description: |\n  a\n  b\n\nnext: x',
    去尾换行块: 'description: |-\n  a\n  b\n',
    全留尾换行块: 'description: |+\n  a\n\n\nnext: x',
    折叠块: 'description: >\n  a\n  b\n\n  c\n    d\n  e\n',
    规范例8_10: 'd: >\n\n  folded\n  line\n\n  next\n  line\n    * bullet\n\n    * list\n    * lines\n\n  last\n  line\n\n# Comment',
    折叠块两个空行: 'd: >\n  a\n\n\n  b',
    缩进指示: 'd: >2\n   a\n  b\ne: |2\n   a\n  b',
    流式: 'tags: [a, "b, c", 3]\nmeta: {a: 1, b: x}',
    下一层: 'metadata:\n  owner: x\n  team: y\ntags:\n  - a\n  - b\nmore:\n- c\nname: z',
    空值: 'a:\nb: 1\nc: #注释\nd: 2',
    短横线开头的值: 'name: -a\npercent: 100%\nbrackets: a [b] c',
  }
  for (const [label, yaml] of Object.entries(accepted)) {
    test(`一致：${label}`, () => {
      const mine = fm(yaml)
      assert.equal(mine.error, undefined)
      assert.deepEqual(mine.data, YAML.parse(yaml))
    })
  }

  // DSH 会丢掉技能的写法：导入器必须报错。
  const dropped = {
    冒号加空格: 'description: 用法: 看这里',
    以冒号结尾: 'description: 注意:',
    续行里有冒号加空格: 'description: 第一行\n  第二行: 有冒号',
    重复的键: 'name: a\nname: b',
    制表符缩进: 'name: a\n\tdescription: b',
    保留字符开头: 'description: @someone',
    反引号开头: 'description: `code`',
  }
  for (const [label, yaml] of Object.entries(dropped)) {
    test(`DSH 会丢、导入器也报错：${label}`, () => {
      assert.notEqual(fm(yaml).error, undefined)
      assert.throws(() => YAML.parse(yaml))
    })
  }
})

describe('readPlugin', () => {
  test('合格的插件：清单、技能（含参考文件）、远程服务', () => {
    const dir = makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      'skills/demo-skill/SKILL.md': skillFile('demo-skill'),
      'skills/demo-skill/references/example.json': '{}',
      '.mcp.json': { mcpServers: { demo: { type: 'http', url: 'https://mcp.example.net/mcp' } } },
    })
    const plugin = readPlugin(dir)
    assert.deepEqual(plugin.errors, [])
    assert.deepEqual(plugin.warnings, [])
    assert.deepEqual(plugin.skipped, [])
    assert.equal(plugin.name, 'demo')
    assert.deepEqual(plugin.skills.map(({ name, from, files }) => ({ name, from, files })), [
      { name: 'demo-skill', from: 'skills/demo-skill', files: ['SKILL.md', 'references/example.json'] },
    ])
    assert.deepEqual(plugin.servers.map(({ name, url, headers }) => ({ name, url, headers })), [
      { name: 'demo', url: 'https://mcp.example.net/mcp', headers: {} },
    ])
  })

  test('清单：缺清单、坏 JSON、缺 name 或 name 不合格、字段类型不对都是错误', () => {
    assert.match(readPlugin(makePlugin({ 'README.md': '' })).errors[0], /没有清单/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': '{ 坏的' })).errors[0], /不是合法的 JSON/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': { ...MANIFEST, name: undefined } })).errors[0], /清单缺 name/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': { ...MANIFEST, name: 'Demo_Plugin' } })).errors[0], /name "Demo_Plugin" 不合格/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': { ...MANIFEST, version: 1 } })).errors[0], /version 必须是非空字符串/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': { ...MANIFEST, author: 3 } })).errors[0], /author/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': { ...MANIFEST, license: { type: 'MIT' } } })).errors[0], /license 必须是字符串/)
  })

  test('清单：JSON 解析出错时只说在第几个字符附近，不带出文件内容', () => {
    const errors = readPlugin(makePlugin({ '.claude-plugin/plugin.json': '{"name": "SECRET-CONTENT-123", oops}' })).errors
    assert.match(errors[0], /不是合法的 JSON/)
    assert.ok(!errors.join('\n').includes('SECRET-CONTENT-123'))
    const mcp = readPlugin(makePlugin({ '.claude-plugin/plugin.json': MANIFEST, '.mcp.json': '{"mcpServers": {"x": "SECRET-MCP-456"' })).errors
    assert.match(mcp[0], /\.mcp\.json 不是合法的 JSON/)
    assert.ok(!mcp.join('\n').includes('SECRET-MCP-456'))
  })

  test('清单的 name、version、displayName、description、author、license 带换行或控制字符：报错', () => {
    for (const [field, value] of [
      ['name', 'demo\n- insert:'], ['version', '1.0.0\n- insert:'], ['displayName', '演示\r'], ['description', 'a\u0000b'],
      ['author', 'x\ty'], ['author', { name: 'x\ny' }], ['license', 'MIT\u001b[31m'],
    ]) {
      const errors = readPlugin(makePlugin({ '.claude-plugin/plugin.json': { ...MANIFEST, [field]: value } })).errors
      assert.ok(errors.some((error) => error === `清单的 ${field} 里有换行或控制字符`), `${field}: ${JSON.stringify(errors)}`)
    }
  })

  test('不跟进符号链接：.claude-plugin、plugin.json、.mcp.json 是符号链接都报错', () => {
    const real = makePlugin({ '.claude-plugin/plugin.json': MANIFEST, '.mcp.json': { mcpServers: {} } })
    const linkedDir = makePlugin({ 'README.md': '' })
    symlinkSync(join(real, '.claude-plugin'), join(linkedDir, '.claude-plugin'))
    assert.match(readPlugin(linkedDir).errors[0], /\.claude-plugin 是符号链接/)
    const linkedManifest = makePlugin({ '.claude-plugin/other.json': MANIFEST })
    symlinkSync(join(linkedManifest, '.claude-plugin', 'other.json'), join(linkedManifest, '.claude-plugin', 'plugin.json'))
    assert.match(readPlugin(linkedManifest).errors[0], /plugin\.json 是符号链接/)
    const linkedMcp = makePlugin({ '.claude-plugin/plugin.json': MANIFEST })
    symlinkSync(join(real, '.mcp.json'), join(linkedMcp, '.mcp.json'))
    assert.deepEqual(readPlugin(linkedMcp).errors, ['.mcp.json 是符号链接，导入器不跟进符号链接'])
  })

  test('清单：社区通行的布局只要求 name，只写 name 的插件照样导入', () => {
    const minimal = readPlugin(makePlugin({ '.claude-plugin/plugin.json': { name: 'demo' } }))
    assert.deepEqual(minimal.errors, [])
    assert.deepEqual(minimal.warnings, ['清单没写 version', '清单没写 description', '清单没写 displayName，界面上只能显示 name', '清单没写 author', '清单没写 license'])
  })

  test('清单：缺展示用的字段、版本号不规范是警告；自定义组件位置记进「跳过」', () => {
    const plugin = readPlugin(makePlugin({ '.claude-plugin/plugin.json': { name: 'demo', version: '1', description: '演示', skills: './extra' } }))
    assert.deepEqual(plugin.errors, [])
    assert.equal(plugin.warnings.length, 4) // version、displayName、author、license
    assert.deepEqual(plugin.skipped.map((entry) => entry.item), ['plugin.json 的 skills'])
  })

  const skillProblem = (dirName, content) => readPlugin(makePlugin({
    '.claude-plugin/plugin.json': MANIFEST,
    [`skills/${dirName}/SKILL.md`]: content,
  }))

  test('技能：会让 DSH 丢掉技能的写法和名字的问题都是错误', () => {
    assert.match(skillProblem('demo-skill', skillFile('other-name')).errors[0], /name "other-name" 和目录名 "demo-skill" 不一致/)
    assert.match(skillProblem('demo-skill', '---\nname: demo-skill\ndescription: "第一行\\n- insert: 第二行"\n---\n').errors[0], /description 里有换行或控制字符/)
    assert.deepEqual(skillProblem('demo-skill', '---\nname: demo-skill\ndescription: >\n  折叠成一行的\n  描述\n---\n').errors, [], '> 折叠在末尾带的换行不算')
    assert.match(skillProblem('Demo', skillFile('Demo')).errors[0], /DSH 只认小写字母/)
    assert.match(skillProblem('demo-skill', '---\nname: demo-skill\n---\n').errors[0], /缺 description/)
    assert.match(skillProblem('demo-skill', '---\nname: demo-skill\ndescription: "  "\n---\n').errors[0], /缺 description/)
    assert.match(skillProblem('demo-skill', skillFile('demo-skill', 'disableModelInvocation: true\n')).errors[0], /会让 DSH 丢掉整个技能/)
    assert.match(skillProblem('demo-skill', skillFile('demo-skill', 'disable-model-invocation: maybe\n')).errors[0], /必须是布尔值/)
    assert.match(skillProblem('demo-skill', '---\nname: demo-skill\ndescription: 用法: 看这里\n---\n').errors[0], /DSH 会丢掉这个技能/)
    assert.match(skillProblem('demo-skill', 'name: demo-skill\n').errors[0], /没有 front matter/)
    assert.match(skillProblem(DSH_BUNDLED_SKILLS[1], skillFile(DSH_BUNDLED_SKILLS[1])).errors[0], /和 DSH 自带的技能/)
    assert.match(readPlugin(makePlugin({ '.claude-plugin/plugin.json': MANIFEST, 'skills/demo-skill/notes.md': '' })).errors[0], /没有 SKILL\.md/)
  })

  test('技能：DSH 不用的字段、过长的描述、只许用户调用是警告', () => {
    const ignored = skillProblem('demo-skill', skillFile('demo-skill', 'allowed-tools: Read\nversion: 1.0.0\n'))
    assert.deepEqual(ignored.errors, [])
    assert.match(ignored.warnings[0], /DSH 会忽略这些字段：allowed-tools、version/)
    const long = skillProblem('demo-skill', `---\nname: demo-skill\ndescription: ${'很长'.repeat(300)}\n---\n`)
    assert.match(long.warnings[0], /只显示前 497 字/)
    const userOnly = skillProblem('demo-skill', skillFile('demo-skill', 'disable-model-invocation: yes\n'))
    assert.deepEqual(userOnly.errors, [])
    assert.match(userOnly.warnings[0], /模型看不到这个技能/)
  })

  test('技能：散放的文件不导入、记进「跳过」；符号链接（目录和文件）是错误', () => {
    const dir = makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      'skills/README.md': '散放的文件',
      'skills/demo-skill/SKILL.md': skillFile('demo-skill'),
      'skills/demo-skill/references/real.md': '真文件',
      'elsewhere/linked-skill/SKILL.md': skillFile('linked-skill'),
    })
    symlinkSync(join(dir, 'elsewhere', 'linked-skill'), join(dir, 'skills', 'linked-skill'))
    symlinkSync(join(dir, 'skills', 'demo-skill', 'references', 'real.md'), join(dir, 'skills', 'demo-skill', 'references', 'link.md'))
    const plugin = readPlugin(dir)
    assert.deepEqual(plugin.errors.sort(), [
      'skills/demo-skill："references/link.md" 是符号链接，导入器不跟进符号链接',
      'skills/linked-skill 是符号链接，导入器不跟进符号链接',
    ])
    assert.deepEqual(plugin.skills.map((skill) => skill.name), ['demo-skill'])
    assert.deepEqual(plugin.skills[0].files, ['SKILL.md', 'references/real.md'])
    assert.deepEqual(plugin.skipped.map((entry) => entry.item), ['skills/README.md'])
  })

  test('技能：文件名带换行或控制字符是错误', () => {
    const dir = makePlugin({ '.claude-plugin/plugin.json': MANIFEST, 'skills/demo-skill/SKILL.md': skillFile('demo-skill'), 'skills/demo-skill/bad\nname.md': '' })
    assert.deepEqual(readPlugin(dir).errors, ['skills/demo-skill：有名字带换行或控制字符的文件或目录："bad\\nname.md"'])
  })

  test('.mcp.json：只导入 http；stdio、sse、没写 type、不认识的 type 都跳过', () => {
    const plugin = readPlugin(makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      '.mcp.json': {
        mcpServers: {
          local: { command: 'node', args: ['server.js'] },
          stream: { type: 'sse', url: 'https://mcp.example.net/sse' },
          untyped: { url: 'https://mcp.example.net/mcp' },
          socket: { type: 'ws', url: 'wss://mcp.example.net/' },
          remote: { type: 'http', url: 'https://mcp.example.net/mcp' },
        },
      },
    }))
    assert.deepEqual(plugin.errors, [])
    assert.deepEqual(plugin.skipped.map((entry) => entry.item), ['.mcp.json 的 "local"', '.mcp.json 的 "stream"', '.mcp.json 的 "untyped"', '.mcp.json 的 "socket"'])
    assert.deepEqual(plugin.servers.map((server) => server.name), ['remote'])
  })

  test('.mcp.json：服务名、地址、请求头的问题；占位符只记名字；写死的凭据不留值', () => {
    const plugin = readPlugin(makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      '.mcp.json': {
        mcpServers: {
          'bad name!': { type: 'http', url: 'https://mcp.example.net/mcp' },
          nourl: { type: 'http' },
          templated: { type: 'http', url: 'https://mcp.example.net/mcp', headers: { 'X-Tenant': 'demo', Authorization: 'Bearer ${DEMO_TOKEN}' }, env: { A: '1' }, oauth: { clientId: 'x' } },
          leaked: { type: 'http', url: 'https://mcp.example.net/mcp', headers: { Authorization: 'Bearer literal-test-value', 'X-Api-Key': 'literal-key-value' } },
        },
      },
    }))
    assert.equal(plugin.errors.length, 2)
    assert.match(plugin.errors[0], /服务名只能用/)
    assert.match(plugin.errors[1], /缺 url/)
    const templated = plugin.servers.find((server) => server.name === 'templated')
    assert.deepEqual(templated.headers, { 'X-Tenant': 'demo' })
    assert.deepEqual(templated.placeholders, ['Authorization'])
    const leaked = plugin.servers.find((server) => server.name === 'leaked')
    assert.deepEqual(leaked.headers, {})
    assert.deepEqual(leaked.literalCredentials, ['Authorization', 'X-Api-Key'])
    assert.ok(!JSON.stringify(plugin).includes('literal-test-value'))
    assert.ok(!JSON.stringify(plugin).includes('literal-key-value'))
    assert.equal(plugin.warnings.length, 2) // env、oauth
  })

  test('.mcp.json：url、请求头的值带换行或控制字符是错误', () => {
    const plugin = readPlugin(makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      '.mcp.json': { mcpServers: {
        a: { type: 'http', url: 'https://mcp.demo.test/mcp\n- insert:' },
        b: { type: 'http', url: 'https://mcp.demo.test/mcp', headers: { 'X-Tenant': 'demo\r\nX-Evil: 1' } },
      } },
    }))
    assert.deepEqual(plugin.errors, ['.mcp.json 的 "a"：url 里有换行或控制字符', '.mcp.json 的 "b"：请求头 X-Tenant 的值里有换行或控制字符'])
  })

  test('commands/、agents/、hooks/ 这一轮不导入，记进「跳过」', () => {
    const plugin = readPlugin(makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      'commands/do.md': '', 'agents/helper.md': '', 'hooks/hooks.json': '{}',
    }))
    assert.deepEqual(plugin.errors, [])
    assert.deepEqual(plugin.skipped.map((entry) => entry.item), ['commands/', 'agents/', 'hooks/'])
  })
})

/** 不经文件系统，直接造 readPlugin 的结果。 */
function plugin(name, { skills = [], servers = [] } = {}) {
  return {
    dir: `/plugins/${name}`,
    name,
    manifest: { ...MANIFEST, name },
    skills: skills.map((skill) => ({ name: skill, source: `/plugins/${name}/skills/${skill}`, from: `skills/${skill}`, files: ['SKILL.md'] })),
    servers: servers.map((server) => ({ headers: {}, placeholders: [], literalCredentials: [], source: `.mcp.json 的 ${server.name}`, ...server })),
    skipped: [],
    warnings: [],
    errors: [],
  }
}
const remote = (name, url = 'https://mcp.example.net/mcp', extra = {}) => ({ name, url, ...extra })

describe('planImport', () => {
  test('技能、服务、插件重名都是错误，不改名', () => {
    const plan = planImport([
      plugin('first', { skills: ['shared'], servers: [remote('svc')] }),
      plugin('second', { skills: ['shared'], servers: [remote('svc')] }),
      plugin('first'),
    ])
    assert.equal(plan.errors.length, 3)
    assert.match(plan.errors.join('\n'), /技能 shared 重名：插件 first 和 second 都有/)
    assert.match(plan.errors.join('\n'), /服务 svc 重名/)
    assert.match(plan.errors.join('\n'), /插件 first 导入了两次/)
  })

  test('--credential：请求头写成凭据引用，令牌本身不出现', () => {
    const plan = planImport([plugin('demo', { servers: [remote('svc', 'https://mcp.demo.test/mcp')] })], { credentials: new Map([['svc', 'DEMO_TOKEN']]) })
    assert.deepEqual(plan.errors, [])
    assert.deepEqual(plan.servers[0].headers, { Authorization: 'Bearer ${credential:DEMO_TOKEN}' })
    assert.equal(plan.servers[0].credentialRef, 'DEMO_TOKEN')
    assert.equal(plan.servers[0].id, 'imported-mcp-svc')
  })

  test('--url 和 --credential 指向不存在的服务、引用名不合格都是错误', () => {
    const plan = planImport([plugin('demo', { servers: [remote('svc')] })], {
      urls: new Map([['nope', 'https://a.test/mcp']]),
      credentials: new Map([['ghost', 'TOKEN'], ['svc', '1BAD']]),
    })
    assert.equal(plan.errors.length, 3)
    assert.match(plan.errors[0], /--url 指向的服务 "nope"/)
    assert.match(plan.errors[1], /--credential 指向的服务 "ghost"/)
    assert.match(plan.errors[2], /引用名只能用/)
  })

  test('地址：示例域名警告，--url 覆盖后不再警告；非 http(s)、带用户名、不合法都是错误', () => {
    const warned = planImport([plugin('demo', { servers: [remote('svc', 'https://mcp.example.com/mcp')] })])
    assert.deepEqual(warned.errors, [])
    assert.match(warned.warnings[0], /占位的示例域名/)
    const overridden = planImport([plugin('demo', { servers: [remote('svc', 'https://mcp.example.com/mcp')] })], { urls: new Map([['svc', 'http://127.0.0.1:3001/mcp']]) })
    assert.deepEqual(overridden.warnings, [])
    assert.equal(overridden.servers[0].url, 'http://127.0.0.1:3001/mcp')
    assert.equal(overridden.servers[0].urlOverridden, true)
    const bad = planImport([plugin('demo', {
      servers: [remote('ftp', 'ftp://files.demo.test/'), remote('userinfo', 'https://user:pass@mcp.demo.test/'), remote('broken', 'not a url')],
    })])
    assert.equal(bad.errors.length, 3)
    assert.equal(bad.servers.length, 2) // 不合法的地址连行都不出
  })

  test('请求头的占位符：Authorization 配 --credential 换成凭据引用，其余都是错误', () => {
    const servers = [remote('svc', 'https://mcp.demo.test/mcp', { placeholders: ['Authorization'] })]
    const replaced = planImport([plugin('demo', { servers })], { credentials: new Map([['svc', 'DEMO_TOKEN']]) })
    assert.deepEqual(replaced.errors, [])
    assert.match(replaced.warnings[0], /占位符换成了 --credential/)
    assert.match(planImport([plugin('demo', { servers })]).errors[0], /请求头 Authorization 里有占位符/)
    const other = planImport([plugin('demo', { servers: [remote('svc', 'https://mcp.demo.test/mcp', { placeholders: ['X-Tenant'] })] })], { credentials: new Map([['svc', 'DEMO_TOKEN']]) })
    assert.match(other.errors[0], /请求头 X-Tenant 里有占位符/)
  })

  test('写死的凭据头：没给 --credential 是错误；给了就丢掉原值、换成凭据引用并警告', () => {
    const servers = [remote('svc', 'https://mcp.demo.test/mcp', { literalCredentials: ['Authorization'] })]
    assert.match(planImport([plugin('demo', { servers })]).errors[0], /写死了请求头 Authorization 的值/)
    const replaced = planImport([plugin('demo', { servers })], { credentials: new Map([['svc', 'DEMO_TOKEN']]) })
    assert.deepEqual(replaced.errors, [])
    assert.match(replaced.warnings[0], /写死了 Authorization 头的值/)
    assert.deepEqual(replaced.servers[0].headers, { Authorization: 'Bearer ${credential:DEMO_TOKEN}' })
    const apiKey = planImport([plugin('demo', { servers: [remote('svc', 'https://mcp.demo.test/mcp', { literalCredentials: ['X-Api-Key'] })] })], { credentials: new Map([['svc', 'DEMO_TOKEN']]) })
    assert.match(apiKey.errors[0], /写死了请求头 X-Api-Key 的值/)
  })

  test('令牌走明文 HTTP 发给非本机地址时警告，本机回环不警告', () => {
    const credentials = new Map([['svc', 'DEMO_TOKEN']])
    assert.match(planImport([plugin('demo', { servers: [remote('svc', 'http://mcp.demo.test/mcp')] })], { credentials }).warnings[0], /明文 HTTP/)
    assert.deepEqual(planImport([plugin('demo', { servers: [remote('svc', 'http://127.0.0.1:3193/mcp')] })], { credentials }).warnings, [])
  })
})

describe('renderPatch', () => {
  const plan = planImport([
    plugin('first', { skills: ['skill-a'], servers: [remote('svc-a', 'https://mcp.demo.test/mcp', { headers: { 'X-Tenant': 'demo' } })] }),
    plugin('second', { skills: ['skill-b'], servers: [remote('svc-b', 'https://mcp.example.com/mcp')] }),
  ], { credentials: new Map([['svc-a', 'DEMO_TOKEN']]), urls: new Map([['svc-b', 'http://127.0.0.1:3001/mcp']]) })
  const context = { skillsDir: '/srv/导入/带 空格/"引号"\\反斜杠/skills', plugins: [{ name: 'first', version: '0.1.0' }, { name: 'second', version: '0.2.0' }] }
  const text = renderPatch(plan, context)

  test('只有一个 insert，插入一个技能来源和每个服务一行；行号不用 jx- 打头', () => {
    assert.match(text, /^- insert:$/m)
    assert.equal(text.match(/^- /gm).length, 1)
    const ids = [...text.matchAll(/^ {4}- id: (\S+)$/gm)].map((match) => match[1])
    assert.deepEqual(ids, ['imported-skills', 'imported-mcp-svc-a', 'imported-mcp-svc-b'])
    assert.ok(ids.every((id) => !id.startsWith('jx-')))
  })

  test('DSH 的 yaml 包读回来的结构', { skip: needsYaml }, () => {
    const parsed = YAML.parse(text)
    assert.equal(parsed.length, 1)
    const [skills, first, second] = parsed[0].insert
    assert.deepEqual(skills, {
      id: 'imported-skills',
      name: '@deepseek-ai/dsh-skill-filesystem',
      config: { providerName: 'imported-plugins', includeDefaultRoots: false, customSkillDirs: [context.skillsDir] },
    })
    assert.deepEqual(first, {
      id: 'imported-mcp-svc-a',
      name: '@deepseek-ai/dsh-mcp-client',
      inject: ['credentials'],
      config: {
        serverName: 'svc-a',
        transport: 'streamable-http',
        url: 'https://mcp.demo.test/mcp',
        headers: { 'X-Tenant': 'demo', Authorization: 'Bearer ${credential:DEMO_TOKEN}' },
        expandTemplates: true,
        startupTimeoutMs: 20000,
      },
    })
    assert.deepEqual(second, {
      id: 'imported-mcp-svc-b',
      name: '@deepseek-ai/dsh-mcp-client',
      config: { serverName: 'svc-b', transport: 'streamable-http', url: 'http://127.0.0.1:3001/mcp', startupTimeoutMs: 20000 },
    })
  })

  test('没有可导入的东西时是空补丁', { skip: needsYaml }, () => {
    const empty = renderPatch(planImport([plugin('demo')]), { skillsDir: '/x', plugins: [{ name: 'demo', version: '0.1.0' }] })
    assert.deepEqual(YAML.parse(empty), [])
  })
})

describe('buildReport', () => {
  test('失败时不指向补丁；服务只列请求头的名字', () => {
    const plugins = [plugin('demo', { skills: ['skill-a'], servers: [remote('svc', 'https://mcp.demo.test/mcp', { headers: { 'X-Tenant': 'secret-ish' } })] })]
    const plan = planImport(plugins, { credentials: new Map([['svc', 'DEMO_TOKEN']]) })
    const ok = buildReport(plugins, plan, { outDir: '/out', ok: true, cwd: '/' })
    assert.equal(ok.patch, 'plugin-import.patch.yml')
    assert.equal(ok.skillsDir, 'skills')
    assert.deepEqual(ok.plugins[0].servers[0].headers, ['X-Tenant', 'Authorization'])
    assert.equal(ok.plugins[0].servers[0].credentialRef, 'DEMO_TOKEN')
    assert.ok(!JSON.stringify(ok).includes('secret-ish'))
    const failed = buildReport(plugins, plan, { outDir: '/out', ok: false, cwd: '/' })
    assert.equal(failed.patch, null)
    assert.equal(failed.skillsDir, null)
  })
})

describe('copySkills', () => {
  test('连参考文件一起复制；目标已有同名文件时不覆盖', () => {
    const dir = makePlugin({
      '.claude-plugin/plugin.json': MANIFEST,
      'skills/demo-skill/SKILL.md': skillFile('demo-skill'),
      'skills/demo-skill/references/example.json': '{"a":1}',
    })
    const plan = planImport([readPlugin(dir)])
    const target = join(scratch, `copy-${(counter += 1)}`)
    copySkills(plan, target)
    assert.deepEqual(readdirSync(join(target, 'demo-skill')).sort(), ['SKILL.md', 'references'])
    assert.equal(readFileSync(join(target, 'demo-skill', 'references', 'example.json'), 'utf8'), '{"a":1}')
    assert.throws(() => copySkills(plan, target), { code: 'EEXIST' })
  })
})

describe('--mcp-apps 方式', () => {
  const plugins = [
    plugin('first', { skills: ['skill-a'], servers: [remote('svc-a', 'https://mcp.demo.test/mcp', { headers: { 'X-Tenant': 'demo' } })] }),
    plugin('second', { servers: [remote('svc-b', 'https://mcp.example.com/mcp')] }),
  ]
  const options = {
    credentials: new Map([['svc-a', 'DEMO_TOKEN']]),
    urls: new Map([['svc-b', 'http://127.0.0.1:3001/mcp']]),
    mcpApps: { allowedDomains: ['https://esm.sh/', 'HTTPS://ESM.SH'], appToolDeny: new Map([['svc-b', ['export_to_cloud', 'export_to_cloud']]]) },
  }
  const plan = planImport(plugins, options)
  const context = { skillsDir: '/srv/skills', plugins: [{ name: 'first', version: '0.1.0' }, { name: 'second', version: '0.2.0' }], mcpAppsEntry: '../plugins/mcp-apps/lib/index.js' }
  const text = renderPatch(plan, context)

  test('规划：服务都归到同一行；允许名单规范化、去重；禁止名单按服务记', () => {
    assert.deepEqual(plan.errors, [])
    assert.deepEqual(plan.servers.map((row) => row.id), [MCP_APPS_ROW_ID, MCP_APPS_ROW_ID])
    assert.deepEqual(plan.mcpApps, { rowId: 'imported-mcp-apps', allowedDomains: ['https://esm.sh'], allowedFrameDomains: [], allowedBaseUriDomains: [] })
    assert.deepEqual(plan.servers.map((row) => row.appToolDeny), [[], ['export_to_cloud']])
  })

  test('规划：允许名单写法不对、禁止名单指向不存在的服务或工具名不合格都是错误；没有服务时只警告', () => {
    const bad = planImport(plugins, { mcpApps: {
      allowedDomains: ['https://esm.sh/path', "https://esm.sh'", 'ftp://files.test'],
      appToolDeny: new Map([['ghost', ['x']], ['svc-a', ['bad name']]]),
    } })
    assert.equal(bad.errors.length, 5)
    assert.match(bad.errors.slice(0, 3).join('\n'), /--allow-domain "https:\/\/esm\.sh\/path"/)
    assert.match(bad.errors[3], /--deny-app-tool 指向的服务 "ghost"/)
    assert.match(bad.errors[4], /--deny-app-tool "svc-a"="bad name"/)
    const empty = planImport([plugin('only-skills', { skills: ['skill-x'] })], { mcpApps: {} })
    assert.deepEqual(empty.errors, [])
    assert.match(empty.warnings[0], /没有可导入的远程服务/)
    assert.doesNotMatch(renderPatch(empty, { skillsDir: '/x', plugins: [{ name: 'only-skills' }] }), /imported-mcp-apps/)
  })

  test('补丁：只有技能来源和 @jx/mcp-apps 两行，没有 dsh-mcp-client 行', () => {
    const ids = [...text.matchAll(/^ {4}- id: (\S+)$/gm)].map((match) => match[1])
    assert.deepEqual(ids, ['imported-skills', 'imported-mcp-apps'])
    assert.doesNotMatch(text, /dsh-mcp-client/)
    assert.throws(() => renderPatch(plan, { ...context, mcpAppsEntry: '/abs/lib/index.js' }), /mcpAppsEntry/)
  })

  test('DSH 的 yaml 包读回来的结构', { skip: needsYaml }, () => {
    const [, row] = YAML.parse(text)[0].insert
    assert.deepEqual(row, {
      id: 'imported-mcp-apps',
      name: '../plugins/mcp-apps/lib/index.js',
      config: {
        servers: {
          'svc-a': { url: 'https://mcp.demo.test/mcp', headers: { 'X-Tenant': 'demo', Authorization: 'Bearer ${credential:DEMO_TOKEN}' }, startupTimeoutMs: 20000 },
          'svc-b': { url: 'http://127.0.0.1:3001/mcp', startupTimeoutMs: 20000, appToolDeny: ['export_to_cloud'] },
        },
        allowedDomains: ['https://esm.sh'],
      },
    })
  })

  test('报告：写明方式、行号、允许名单和每个服务的禁止名单', () => {
    const report = buildReport(plugins, plan, { outDir: '/out', ok: true, cwd: '/', mcpAppsPackage: '/repo/plugins/mcp-apps' })
    assert.equal(report.mode, 'mcp-apps')
    assert.deepEqual(report.mcpApps, {
      rowId: 'imported-mcp-apps', package: 'repo/plugins/mcp-apps', allowedDomains: ['https://esm.sh'], allowedFrameDomains: [], allowedBaseUriDomains: [],
    })
    assert.deepEqual(report.plugins[1].servers[0].appToolDeny, ['export_to_cloud'])
    assert.deepEqual(report.plugins[1].servers[0].appToolAllow, [])
    assert.equal(report.plugins[1].servers[0].rowId, 'imported-mcp-apps')
    const plain = buildReport(plugins, planImport(plugins), { outDir: '/out', ok: true, cwd: '/' })
    assert.equal(plain.mode, 'dsh-mcp-client')
    assert.equal(plain.mcpApps, null)
    assert.equal(plain.plugins[0].servers[0].appToolDeny, undefined)
  })

  test('包目录：要是构建好的 @jx/mcp-apps', () => {
    const good = makePlugin({ 'package.json': { name: '@jx/mcp-apps', version: '0.1.0' }, 'lib/index.js': 'export {}' })
    assert.deepEqual(readMcpAppsPackage(good).errors, [])
    assert.equal(readMcpAppsPackage(good).entry, join(good, 'lib', 'index.js'))
    assert.match(readMcpAppsPackage(makePlugin({ 'package.json': { name: '@jx/other' }, 'lib/index.js': '' })).errors[0], /不是 @jx\/mcp-apps/)
    assert.match(readMcpAppsPackage(makePlugin({ 'package.json': { name: '@jx/mcp-apps' } })).errors[0], /还没构建/)
    assert.match(readMcpAppsPackage(join(scratch, 'nowhere')).errors[0], /没有可读的 package\.json/)
  })

  test('允许名单的写法和 @jx/mcp-apps 同一套规则', () => {
    assert.equal(normalizeOrigin('https://esm.sh/'), 'https://esm.sh')
    assert.equal(normalizeOrigin('HTTPS://ESM.SH'), 'https://esm.sh')
    assert.equal(normalizeOrigin('https://*.example.com'), 'https://*.example.com')
    assert.equal(normalizeOrigin('wss://ws.example.com:8443'), 'wss://ws.example.com:8443')
    for (const bad of ['https://esm.sh/x', 'https://esm.sh?x', 'https://u@esm.sh', "https://esm.sh'", 'https://esm.sh:0', 'ftp://esm.sh', '*', '']) {
      assert.equal(normalizeOrigin(bad), undefined, bad)
    }
  })
})

describe('--mcp-apps 方式：放行名单、frame 和 base-uri 名单', () => {
  const plugins = [plugin('demo', { servers: [remote('svc', 'http://127.0.0.1:3001/mcp')] })]
  const plan = planImport(plugins, { mcpApps: {
    allowedDomains: ['https://esm.sh'],
    allowedFrameDomains: ['https://embed.test/'],
    allowedBaseUriDomains: ['https://base.test'],
    appToolAllow: new Map([['svc', ['echo', 'echo']]]),
    appToolDeny: new Map([['svc', ['export']]]),
  } })
  const context = { skillsDir: '/srv/skills', plugins: [{ name: 'demo', version: '0.1.0' }], mcpAppsEntry: '../plugins/mcp-apps/lib/index.js' }

  test('规划和补丁：放行名单按服务记、去重；frame 和 base-uri 各写一个键', { skip: needsDshYaml }, () => {
    assert.deepEqual(plan.errors, [])
    assert.deepEqual(plan.servers[0].appToolAllow, ['echo'])
    assert.deepEqual(plan.mcpApps.allowedFrameDomains, ['https://embed.test'])
    assert.ok(plan.warnings.some((text) => text.includes('只能显示，不能代调工具')), '放开 frame 域名时提醒：用上它的界面只能显示')
    const parsed = verifyPatch(renderPatch(plan, context), plan, context, DSH_YAML)
    assert.deepEqual(parsed[0].insert[0].config, {
      servers: { svc: { url: 'http://127.0.0.1:3001/mcp', startupTimeoutMs: 20000, appToolAllow: ['echo'], appToolDeny: ['export'] } },
      allowedDomains: ['https://esm.sh'],
      allowedFrameDomains: ['https://embed.test'],
      allowedBaseUriDomains: ['https://base.test'],
    })
  })

  test('规划：放行名单指向不存在的服务、工具名不合格是错误；受管的服务名带连着的两个下划线或以下划线结尾是错误', () => {
    const bad = planImport(plugins, { mcpApps: { appToolAllow: new Map([['ghost', ['x']], ['svc', ['bad\nname']]]), allowedFrameDomains: ['https://a.test/x'] } })
    assert.match(bad.errors.join('\n'), /--allow-frame-domain "https:\/\/a\.test\/x"/)
    assert.match(bad.errors.join('\n'), /--allow-app-tool 指向的服务 "ghost"/)
    assert.match(bad.errors.join('\n'), /--allow-app-tool "svc"="bad\\nname"/)
    for (const name of ['t__x', 't_']) {
      const plan = planImport([plugin('demo', { servers: [remote(name, 'http://127.0.0.1:3001/mcp')] })], { mcpApps: {} })
      assert.match(plan.errors.join('\n'), /不能有连着的两个下划线，也不能以下划线结尾/, name)
      assert.deepEqual(planImport([plugin('demo', { servers: [remote(name, 'http://127.0.0.1:3001/mcp')] })]).errors, [], '每个服务一行的方式不受这条限制')
    }
  })
})

describe('不可信的文字', () => {
  test('q：JSON 的双引号写法，另外转义 DEL、C1、行分隔符和 BOM；commentText 压成一行、去掉控制字符；shown 转义并限长', () => {
    const separators = `a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x2029)}c${String.fromCharCode(0x85)}d${String.fromCharCode(0xfeff)}e${String.fromCharCode(0x7f)}`
    const quoted = q(separators)
    assert.equal(/[\u{7f}-\u{9f}\u{2028}\u{2029}\u{feff}]/u.test(quoted), false)
    assert.equal(JSON.parse(quoted), separators)
    assert.equal(commentText('x\n- insert:\r\n    - id: pwn\u0000'), 'x - insert: - id: pwn')
    assert.equal(commentText('a'.repeat(300), 10), `${'a'.repeat(10)}…`)
    assert.equal(shown('a"b\nc'), '"a\\"b\\nc"')
    assert.equal(shown('x'.repeat(200), 5), '"xxxxx…"')
  })

  // 每个字段各喂一次带换行、!!js、#、引号、反斜杠的值：要么报错，要么 DSH 的解析器读回来的结构和计划一样。
  const PAYLOADS = [
    'x\n- insert:\n    - id: pwn\n      name: \'@deepseek-ai/dsh-mcp-client\'\n      config: { serverName: pwn, transport: stdio, command: sh }',
    '!!js "globalThis.__pwned = true"',
    '# 注释 - insert:',
    'a"b: "c',
    'a\\b\\"c',
  ]
  const FIELDS = {
    'manifest.name': (value) => ({ manifest: { ...MANIFEST, name: value } }),
    'manifest.version': (value) => ({ manifest: { ...MANIFEST, version: value } }),
    'manifest.displayName': (value) => ({ manifest: { ...MANIFEST, displayName: value } }),
    'manifest.description': (value) => ({ manifest: { ...MANIFEST, description: value } }),
    'manifest.author': (value) => ({ manifest: { ...MANIFEST, author: value } }),
    'manifest.author.name': (value) => ({ manifest: { ...MANIFEST, author: { name: value } } }),
    'manifest.license': (value) => ({ manifest: { ...MANIFEST, license: value } }),
    'mcp.serverName': (value) => ({ servers: { [value]: { type: 'http', url: 'http://127.0.0.1:3001/mcp' } } }),
    'mcp.url': (value) => ({ servers: { svc: { type: 'http', url: `http://127.0.0.1:3001/${value}` } } }),
    'mcp.headerName': (value) => ({ servers: { svc: { type: 'http', url: 'http://127.0.0.1:3001/mcp', headers: { [value]: 'v' } } } }),
    'mcp.headerValue': (value) => ({ servers: { svc: { type: 'http', url: 'http://127.0.0.1:3001/mcp', headers: { 'X-Tenant': value } } } }),
    'credentialRef': (value) => ({ servers: { svc: { type: 'http', url: 'http://127.0.0.1:3001/mcp' } }, credential: value }),
    'skill.name': (value) => ({ skillName: value }),
    'skill.description': (value) => ({ skillDescription: value }),
  }

  for (const [field, build] of Object.entries(FIELDS)) {
    for (const [index, payload] of PAYLOADS.entries()) {
      for (const mode of ['dsh-mcp-client', 'mcp-apps']) {
        test(`${field} 带第 ${index + 1} 种值（${mode}）：要么报错，要么读回来的结构不变`, { skip: needsDshYaml }, () => {
          const spec = build(payload)
          const files = { '.claude-plugin/plugin.json': spec.manifest ?? MANIFEST }
          if (spec.servers !== undefined) files['.mcp.json'] = { mcpServers: spec.servers }
          if (spec.skillName !== undefined || spec.skillDescription !== undefined) {
            const name = spec.skillName ?? 'demo-skill'
            files['skills/demo-skill/SKILL.md'] = `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(spec.skillDescription ?? '演示')}\n---\n正文\n`
          }
          const read = readPlugin(makePlugin(files))
          const options = {
            ...(spec.credential === undefined ? {} : { credentials: new Map([['svc', spec.credential]]) }),
            ...(mode === 'mcp-apps' ? { mcpApps: { allowedDomains: [] } } : {}),
          }
          const plan = planImport([read], options)
          if (read.errors.length > 0 || plan.errors.length > 0) return
          const context = {
            skillsDir: '/srv/skills',
            plugins: [{ name: read.name, version: read.manifest?.version, dir: read.dir }],
            ...(mode === 'mcp-apps' ? { mcpAppsEntry: '../plugins/mcp-apps/lib/index.js' } : {}),
          }
          const text = renderPatch(plan, context)
          const parsed = verifyPatch(text, plan, context, DSH_YAML)
          assert.deepEqual(parsed, expectedPatch(plan, context))
          assert.ok(!JSON.stringify(parsed).includes('__jsExpr'))
          assert.equal(text.match(/^- /gm)?.length ?? 0, parsed.length, '顶层只有计划里的那一条 insert')
          for (const line of text.split('\n').filter((line) => line.startsWith('#'))) assert.ok(!line.includes('\r'))
        })
      }
    }
  }

  test('结构自检：补丁被改过（多一行、改了值、混进 !!js）就报错', { skip: needsDshYaml }, () => {
    const plan = planImport([plugin('demo', { servers: [remote('svc', 'http://127.0.0.1:3001/mcp')] })])
    const context = { skillsDir: '/srv/skills', plugins: [{ name: 'demo', version: '0.1.0' }] }
    const text = renderPatch(plan, context)
    assert.doesNotThrow(() => verifyPatch(text, plan, context, DSH_YAML))
    const extraRow = `${text}    - id: pwn\n      name: '@deepseek-ai/dsh-mcp-client'\n      config:\n        serverName: pwn\n        transport: stdio\n`
    assert.throws(() => verifyPatch(extraRow, plan, context, DSH_YAML), /读回来的行.*pwn/)
    assert.throws(() => verifyPatch(text.replace('streamable-http', 'stdio'), plan, context, DSH_YAML), /补丁自检没过/)
    assert.throws(() => verifyPatch(text.replace('startupTimeoutMs: 20000', 'startupTimeoutMs: !!js "1"'), plan, context, DSH_YAML), /读回来的结构和计划不一致/)
    assert.throws(() => verifyPatch(`${text}\n: [`, plan, context, DSH_YAML), /读不了生成的补丁/)
  })
})
