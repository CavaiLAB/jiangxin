import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(new URL('../package.json', import.meta.url))
const { parseDocument, Document } = require('yaml')
const dir = new URL('./', import.meta.url)
const overrides = new Document([])
for (const name of ['standard', 'ptc', 'cordis']) {
  const source = require.resolve('@deepseek-ai/dsh-web-app/package.json')
  const path = new URL('presets/' + name + '.patch.yml', pathToFileURL(source))
  const upstream = parseDocument(readFileSync(path, 'utf8'))
  const row = upstream.getIn([0, 'insert', 0])
  const plugins = row.getIn(['config', 'plugins'])
  if (upstream.errors.length || !plugins?.items?.some(item => item.get('id') === 'tool-plugin-manager'))
    throw new Error('需要重新核对 DSH 预设 ' + name)
  // 托管实例没有安装插件的管理服务，子会话预设也须移除相应工具。
  plugins.items = plugins.items.filter(item => !['tool-plugin-manager', 'tool-plugin-market'].includes(item.get('id')))
  row.delete('name')
  overrides.contents.add(row)
}
writeFileSync(new URL('presets.yml', dir), String(overrides))
