import type { Context } from '@deepseek-ai/cordis'
import { LockKeyhole } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { VaultApi } from '../shared/index.ts'
import { createVaultRoute } from './vault-page.tsx'

export { createVaultRoute, VaultWorkbench, parseDotEnvEntries } from './vault-page.tsx'

export function createVaultPlugin(api: VaultApi) {
  return {
    name: 'jx.vault.admin',
    inject: ['jx.admin.pages'] as const,
    apply(ctx: Context) {
      ctx.effect(() => ctx['jx.admin.pages'].register({
        id: 'vault', routes: ['vault'], label: '凭据保险箱', group: '系统管理', order: 35,
        icon: () => <LockKeyhole aria-hidden />, Component: createVaultRoute(api),
      }), 'jx.vault: admin')
    },
  }
}

export interface PickerProps {
  api: VaultApi
  value: string
  onChange(value: string): void
  id?: string
  disabled?: boolean
  placeholder?: string
  category?: string
}

/** 仅消费脱敏元数据，永远不调用明文查看接口。 */
export function VaultReferencePicker({ api, id, value, onChange, disabled, placeholder, category }: PickerProps) {
  const [options, setOptions] = useState<{ ref: string; label: string }[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const ctrl = new AbortController()
    setFailed(false)
    setOptions(undefined)
    if (!api.vaultItems) { setFailed(true); return }
    api.vaultItems(ctrl.signal).then(({ items }) => {
      if (!ctrl.signal.aborted) setOptions(items.flatMap(item =>
        category && item.category !== category ? [] : item.entries.filter(e => e.isSecret).map(e => ({
          ref: 'secretRef://platform/vault/' + item.id + '#' + e.key,
          label: item.name + ' · ' + e.key,
        }))))
    }).catch(() => { if (!ctrl.signal.aborted) setFailed(true) })
    return () => ctrl.abort()
  }, [api, category])
  return <select id={id} value={value} disabled={disabled || !options?.length} onChange={e => onChange(e.target.value)}>
    <option value="">{failed ? '无法读取保险箱，请检查权限' : !options ? '正在读取凭据…' :
      !options.length ? '请先在凭据保险箱添加密钥' : placeholder || '选择凭据'}</option>
    {options?.map(o => <option key={o.ref} value={o.ref}>{o.label}</option>)}
  </select>
}
