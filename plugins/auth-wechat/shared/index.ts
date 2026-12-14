export const wechatAppIdRule = /^[A-Za-z0-9]{1,64}$/

export interface WechatBindingApi {
  wechatBinding(signal?: AbortSignal): Promise<{ bound: boolean }>
  bindWechat(signal?: AbortSignal): Promise<{ image: Blob; expiresIn: number }>
  unbindWechat(signal?: AbortSignal): Promise<void>
}
