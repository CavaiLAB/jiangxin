import type { AuthorizeUrl, LoginPageUrl, UpstreamUrl } from './entry.ts'

/** 只有校验过的地址才能顶层跳转：类型上只收 entry.ts 里那几个函数给出的地址。 */
export type Destination = AuthorizeUrl | LoginPageUrl | UpstreamUrl

/**
 * 页面离开的唯一出口。单测里替换成记录器，不真的跳。
 * 不经它就离开页面的只有普通链接（开通申请的两个入口，同源的固定路径）。
 */
export const navigation = {
  assign(url: Destination): void {
    window.location.assign(url)
  },
  replace(url: Destination): void {
    window.location.replace(url)
  },
}
