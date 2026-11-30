/** 当前登录主体的最小视图。 */
export interface JxSession {
  readonly subject: string
  readonly displayName?: string
  readonly tenantId?: string
}

/**
 * 平台会话服务：只暴露当前身份与退出/切换入口，不向插件暴露任何原始令牌。
 */
export interface JxSessionService {
  getSession(): JxSession | null
  subscribe(listener: () => void): () => void
  signInUrl(selectWorkspace?: boolean): string
  logout(): Promise<string>
}
