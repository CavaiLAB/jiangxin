import type { Context } from '@deepseek-ai/cordis'
import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WechatBindingApi } from '../shared/index.ts'

export function WechatBinding({ api }: { api: WechatBindingApi }) {
  const [bound, setBound] = useState<boolean>()
  const [challenge, setChallenge] = useState<{ qr_image: string; expires_in: number }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const until = Date.now() + (challenge?.expires_in ?? 0) * 1000
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const result = await api.wechatBinding(signal)
        if (signal.aborted) return
        setBound(result.bound)
        if (!challenge) return
        if (result.bound) setChallenge(undefined)
        else if (Date.now() < until) timer = setTimeout(refresh, 2500)
        else { setChallenge(undefined); setError('二维码已过期，请重新扫码。') }
      } catch { if (!signal.aborted) setError('无法获取绑定状态，请确认登录后刷新。') }
    }
    void refresh()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [api, challenge])

  async function change() {
    setBusy(true)
    setError('')
    try {
      if (bound) {
        await api.unbindWechat()
        setBound(false)
      } else setChallenge(await api.bindWechat())
    } catch { setError('操作失败，请检查登录状态和微信配置后重试。') }
    finally { setBusy(false) }
  }
  return <section className="jx-stack-lg">
    <h1>微信账号</h1>
    <p>{bound === undefined ? '正在检查绑定状态…' : bound ? '已绑定微信。解绑后需要重新验证手机号。' : '请用微信扫码，并授权当前账号已验证的手机号。'}</p>
    {challenge && <img width="192" height="192" alt="微信绑定二维码" src={challenge.qr_image} />}
    {error && <p role="alert">{error}</p>}
    <Button disabled={busy || bound === undefined} onClick={() => void change()}>{bound ? '解除绑定' : challenge ? '刷新二维码' : '扫码绑定'}</Button>
  </section>
}
declare module '@deepseek-ai/cordis' {
  interface Context { 'jx.account.wechat': typeof WechatBinding }
}
export const wechatBindingPlugin = {
  name: 'jx.auth-wechat.account',
  apply(ctx: Context) { ctx.provide('jx.account.wechat', WechatBinding) },
}
