// 将随管理端构建的应用清单导出到发布目录，供身份服务加载。
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw new Error('请指定空的输出目录')
const plugins = new URL('../platform/apps/', import.meta.url)
const files = new Map()
for (const name of (await readdir(plugins)).sort()) {
  const entry = new URL(name + '/src/application.ts', plugins)
  try {
    await readFile(entry)
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') continue
    throw err
  }
  const raw = await readFile(new URL(name + '/application.json', plugins))
  const { code, schemaVersion } = JSON.parse(raw)
  if (schemaVersion !== 1 || typeof code !== 'string' || !/^[a-z][a-z0-9._-]{1,47}$/.test(code) || files.has(code)) {
    throw new Error('应用标识重复或清单版本不受支持 ' + name)
  }
  files.set(code, raw)
}
if (!files.size) throw new Error('未找到应用清单')
await mkdir(output, { recursive: true })
if ((await readdir(output)).length) throw new Error('输出目录必须为空')
for (const [code, raw] of files) await writeFile(join(output, code + '.json'), raw, { flag: 'wx' })
