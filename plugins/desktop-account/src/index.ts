/**
 * @jx/desktop-account 的宿主一半：什么都不做。
 *
 * 这个包只有浏览器一半在做事（侧栏底部的账号行，见 src/client/）。DSH 的插件行按包的 main 取宿主一半，
 * 所以这里留一个空的插件。账号信息和两个动作（登录、退出登录）都经客户端的预加载、由客户端的主进程处理，不经过 DSH 的宿主。
 */
import type { Context } from '@deepseek-ai/cordis'

/** Cordis 插件名。 */
export const name = 'jx-desktop-account'

/**
 * 挂上插件：宿主这一侧没有要做的事。
 * @param _ctx 插件上下文。
 */
export function apply(_ctx: Context): void {
  // 有意留空。
}
