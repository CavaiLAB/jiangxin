/**
 * 界面上的文字。DSH 的规矩：界面文字都放在词典里，按命名空间注册，同时给出中文和英文；组件里不写死任何字。
 */

/** 文案命名空间，归这个插件所有。 */
export const NS = 'jx.mcpApps'

/** 中文。 */
export const zh = {
  'title': '{server} 的界面',
  'state.loading': '正在加载界面…',
  'state.preparing': '模型正在写入参',
  'state.running': '运行中',
  'notice.unavailable': '{server} 现在没连上（{reason}），界面显示不了。',
  'notice.unknownView': '这个工具现在没有可显示的界面。',
  'notice.noArguments': '这次调用的入参不在已加载的记录里，界面显示不了。',
  'notice.missingDomains': '{server} 的界面要从这些地址加载内容：{domains}。管理员还没有放开（@jx/mcp-apps 的 allowedDomains），界面可能显示不全或起不来。',
  'notice.initTimeout': '界面没有在 {seconds} 秒内启动，已经关掉。',
  'notice.navigated': '界面把自己导航到了别的地址，已经关掉，不再和它通信。',
  'reason.connecting': '正在连接',
  'reason.waiting-credentials': '在等凭据',
  'reason.disconnected': '连接断了',
  'reason.failed': '连接失败',
  'reason.resource-invalid': '界面资源格式不对',
  'fallback.empty': '（没有文字结果）',
  'frame.title': '{server} 提供的界面（在沙箱里运行）',
  'panel.title': '界面',
  'panel.empty': '这个会话里还没有带界面的工具调用。调用了以后，最近那一次的界面显示在这里。',
  'panel.open': '在右侧打开',
  'panel.openAria': '在右侧打开 {server} 的界面',
}

/** 中文词典的键。 */
export type McpAppsKey = keyof typeof zh

/** 英文。 */
export const en: Record<McpAppsKey, string> = {
  'title': 'App from {server}',
  'state.loading': 'Loading the app…',
  'state.preparing': 'The model is writing the arguments',
  'state.running': 'Running',
  'notice.unavailable': '{server} is not connected ({reason}), so its app cannot be shown.',
  'notice.unknownView': 'This tool has no app to show right now.',
  'notice.noArguments': 'The arguments of this call are not in the loaded history, so the app cannot be shown.',
  'notice.missingDomains': 'The app from {server} loads content from: {domains}. These are not allowed yet (allowedDomains of @jx/mcp-apps), so the app may be incomplete or fail to start.',
  'notice.initTimeout': 'The app did not start within {seconds} seconds and was closed.',
  'notice.navigated': 'The app navigated itself to another address. It was closed and receives no further messages.',
  'reason.connecting': 'connecting',
  'reason.waiting-credentials': 'waiting for credentials',
  'reason.disconnected': 'disconnected',
  'reason.failed': 'connection failed',
  'reason.resource-invalid': 'invalid app resource',
  'fallback.empty': '(no text result)',
  'frame.title': 'App provided by {server} (sandboxed)',
  'panel.title': 'Apps',
  'panel.empty': 'No tool with an app has been called in this conversation yet. Once one is, the app of the latest call shows here.',
  'panel.open': 'Open on the right',
  'panel.openAria': 'Open the app from {server} on the right',
}
