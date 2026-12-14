// 源码导入、构建图和最终打包结果分别检查，避免未引用文件绕过入口限制。
export function checkPublicArtifact(file, text) {
  if (/(?:^|[/\\])admin(?:[/\\]|$)|(?:^|[/\\])console-workbench(?:[/\\]|$)/i.test(file) ||
      /\/api\/(?:model-gateway|integrations|connections\/admin|admin|vault|org-console)(?:\/|\b)|@jx\/console-workbench|jx\.admin\./.test(text))
    throw new Error('公开或工作区产物包含管理端模块或接口 ' + file)
}
export function checkClientPackage(entries) {
  for (const [path, file] of entries) {
    if (path === 'package/package.json' || /\.md$/i.test(path)) continue
    if (/^package\/(?:dist|auth|account|server|src|admin)\//.test(path)) throw new Error('客户端安装包包含非客户端目录 ' + path)
    checkPublicArtifact(path, /\.(?:[cm]?js|css|html|map)$/.test(path) ? file.content.toString('utf8') : '')
  }
}
