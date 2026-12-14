import ts from 'typescript'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readPlugin } from '../packages/plugin-build/src/manifest.mjs'

const areas = ['admin','auth','account','host','client','shared']
const root = fileURLToPath(new URL('../plugins', import.meta.url))
export function checkSource(dir, file) {
  const role = relative(dir, file).split('/')[0]
  const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const fail = message => { throw new Error(file + ' ' + message) }
  function visit(node) {
    let spec
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) spec = node.moduleSpecifier
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(ast) === 'require')) {
      spec = node.arguments[0]
      if (!spec || !ts.isStringLiteralLike(spec)) fail('不支持运行时拼接模块路径')
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) spec = node.argument.literal
    if (spec && ts.isStringLiteralLike(spec)) {
      const id = spec.text
      if (id.startsWith('.')) {
        const next = relative(dir, resolve(dirname(file), id)).split('/')[0]
        if (next !== role && next !== 'shared') fail('禁止跨入口引用 ' + id)
      } else {
        const match = id.match(/^@jx\/[^/]+\/(admin|auth|account|client|host|server)(?:\/|$)/)
        if (match && match[1] !== role) fail('禁止跨端导入 ' + id)
        if (role === 'shared' && !node.importClause?.isTypeOnly && !node.isTypeOnly) fail('共享代码只允许本地纯函数和类型依赖')
        if (role !== 'admin' && id.startsWith('@jx/console-workbench')) fail('管理端专属依赖')
        if (role !== 'host' && (id.startsWith('node:') || id.includes('/dsh-host-'))) fail('宿主专属依赖')
        if (id.startsWith('/') || id.includes('/src/') || id.includes('../')) fail('禁止直接访问包内部路径')
      }
    }
    if (role === 'shared' && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) ||
      ts.isIdentifier(node) && ['window','document','navigator','localStorage','process','Buffer','globalThis'].includes(node.text))) fail('共享代码不得访问端专属环境')
    ts.forEachChild(node, visit)
  }
  visit(ast)
}
export function checkPlugin(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json')))
  const entries = readPlugin(dir, pkg)
  for (const role of areas) {
    if (!existsSync(join(dir, role))) continue
    if (!entries[role]) throw new Error('未声明入口 ' + role)
    for (const file of readdirSync(join(dir, role), {recursive:true})) {
      if (/\.[cm]?[jt]sx?$/.test(file)) checkSource(dir, join(dir, role, file))
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const name of readdirSync(root)) {
    if (!existsSync(join(root,name,'.kun-plugin/plugin.json')) || !existsSync(join(root,name,'package.json'))) continue
    checkPlugin(join(root,name))
    console.log('入口校验通过',name)
  }
}
