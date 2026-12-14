import type { Context } from '@deepseek-ai/cordis'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { ScanMark, WechatLogin, WechatMark, WechatScan } from './WechatLogin.tsx'

export { ScanMark, WechatLogin, WechatMark, WechatScan } from './WechatLogin.tsx'

function WechatChannel(props: AuthChannelViewProps) {
  return props.compact ? <WechatScan {...props} compact={props.compact} /> : <WechatLogin {...props} />
}

export const authWechatPlugin = {
  name: 'jx.auth-wechat',
  kunPluginId: 'kun.identity.auth.wechat',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.channels'].register({
      id: 'wechat',
      kunPluginId: 'kun.identity.auth.wechat',
      placement: 'secondary',
      order: 10,
      label: t => t('method.wechat'),
      titleKey: 'wechat.title',
      unavailableKey: 'wechat.unavailable',
      icon: () => <WechatMark />,
      available: methods => !!methods?.wechat,
      View: WechatChannel,
      method: 'wechat',
      compact: { label: t => t('compact.method.wechat'), icon: () => <ScanMark /> },
    }), 'jx.auth-wechat: channel')
  },
}
