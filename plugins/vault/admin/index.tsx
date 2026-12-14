import type { NativeApplication } from '@jx/platform/contracts'
import type { Context } from '@deepseek-ai/cordis'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@jx/ui-kit'
import { LockKeyhole } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { VaultApi } from '../shared/index.ts'
import { createVaultRoute } from './vault-page.tsx'

export { createVaultRoute, VaultWorkbench, parseDotEnvEntries } from './vault-page.tsx'

export function createVaultPlugin(api: VaultApi, owner?: NativeApplication['manifest']) {
  const menu = owner?.menus.find(item => item.id === 'vault')
  return {
    name: 'jx.vault.admin',
    inject: ['jx.admin.pages'] as const,
    apply(ctx: Context) {
      if (!api.vaultItems) return
      ctx.effect(() => ctx['jx.admin.pages'].register({
        id: 'vault', routes: ['vault'], label: menu?.name ?? '保险库',
        group: owner?.name ?? '服务管理', appCode: owner?.code, menuCode: menu?.code,
        order: owner && menu ? 120 + owner.menus.indexOf(menu) : 12,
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
  const prompt = failed ? '无法读取保险库，请检查权限' : !options ? '正在读取凭据…' :
    !options.length ? '请先在保险库添加密钥' : placeholder || '选择凭据'
  const items = [{ value: '', label: prompt }, ...(options ?? []).map(o => ({ value: o.ref, label: o.label }))]
  return <Select items={items} value={value} disabled={disabled || !options?.length} onValueChange={next => {
    if (next !== null) onChange(next)
  }}>
    <SelectTrigger id={id} className="jx:w-full"><SelectValue /></SelectTrigger>
    <SelectContent>{items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
  </Select>
}
