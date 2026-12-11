import type { ComponentType, ReactNode } from 'react'

/** 页面插件渲染时从宿主拿到的标准属性。 */
export interface JxPageProps {
  /** 当前子路径或页签键（同一页面含多个子路由时用）。 */
  readonly route: string
  readonly navigate: (route: string) => void
  readonly onAccessError: (error: unknown) => void
}

/** 一个注册到宿主导航与主区域的页面插件描述符。 */
export interface JxPageDescriptor {
  /** 唯一页面标识。 */
  readonly id: string
  /** 匹配到的路由名列表；第一项作为默认入口路由。 */
  readonly routes: readonly [string, ...string[]]
  /** 导航分组名，例如「服务管理」。 */
  readonly group: string
  /** 导航与标题显示名称。 */
  readonly label: string
  /** 同组排序权重，数值越小越靠前。 */
  readonly order: number
  /** 可选的服务端权限点，管理端用授权结果过滤导航。 */
  readonly permission?: string
  /** 工作空间页面仅对已选择租户的登录用户开放。 */
  readonly audience?: 'workspace'
  /** 归属应用编码（默认系统核心功能为 mainSystem，业务插件应用填如 ota_market / mes）。 */
  readonly appCode?: string
  /** 关联的菜单权限编码（如 ota.apps），与后台菜单管理及权限管理动态联动。 */
  readonly menuCode?: string
  /** 侧栏图标渲染函数。 */
  readonly icon: () => ReactNode
  /** 页面组件。 */
  readonly Component: ComponentType<JxPageProps>
}

/**
 * 页面注册服务：插件按契约注册整页功能，由管理端宿主或 DSH 桥接层统一挂载到导航与内容区。
 */
export interface JxPagesService {
  register(descriptor: JxPageDescriptor): () => void
  list(): readonly JxPageDescriptor[]
  findByRoute(route: string): JxPageDescriptor | undefined
  subscribe(listener: () => void): () => void
}
