import { useEffect, useLayoutEffect, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { applyThemeScheme } from '@jx/platform/standalone'
import { Drawer } from '@jx/ui-kit'

export const schemes = [
  { value: 'system', name: '跟随系统', Icon: Monitor },
  { value: 'light', name: '浅色', Icon: Sun },
  { value: 'dark', name: '深色', Icon: Moon },
] as const
const variants = [{ value: 'floating', name: '悬浮' }, { value: 'inset', name: '内嵌' }, { value: 'standard', name: '标准' }] as const
// 第一个是缺省（和 @jx/brand-theme 的 palette.ts 里的主色一致）；匠心红留作可选。
const colors = [
  ['科技蓝', '#1664ff'], ['匠心红', '#bd3f2b'], ['靛蓝', '#5856cf'], ['紫色', '#8254ce'],
  ['青色', '#0b8295'], ['绿色', '#178353'], ['金色', '#aa7106'], ['橙色', '#c35b0b'],
] as const
export type Appearance = {
  scheme: typeof schemes[number]['value']
  variant: typeof variants[number]['value']
  color: string
  collapsed: boolean
}
const defaults: Appearance = { scheme: 'system', variant: 'floating', color: colors[0][1], collapsed: false }
// v2：缺省主题色从匠心红换成蓝色。以前打开过管理端的浏览器存的是整份设置（含当时缺省的红），
// 换个键名让它们回到新缺省一次，不逐项迁移；旧键不再读。
export const APPEARANCE_STORAGE_KEY = 'jx.console.appearance.v2'
const key = APPEARANCE_STORAGE_KEY

const ACCENT_TOKENS = [
  '--dsw-alias-brand-primary',
  '--dsw-alias-button-primary-fill',
  '--dsw-alias-button-primary-hover',
  '--dsw-alias-state-business-primary',
  '--dsw-alias-link',
  '--dsw-alias-brand-primary-new-colorprimary-new-color',
  '--dsw-alias-state-business-tertiary',
  '--dsw-alias-border-selected',
] as const

function readAppearance(): Appearance {
  try {
    const stored: Partial<Appearance> = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}
    return {
      scheme: schemes.find(s => s.value === stored.scheme)?.value ?? defaults.scheme,
      variant: variants.find(v => v.value === stored.variant)?.value ?? defaults.variant,
      color: typeof stored.color === 'string' && /^#[\da-f]{6}$/i.test(stored.color) ? stored.color : defaults.color,
      collapsed: stored.collapsed === true,
    }
  } catch { return defaults }
}

// 保持浅/深底色上的强调文字与主按钮文字都有足够对比度。
function accentTone(color: string, dark: boolean) {
  const channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16))
  for (let step = 0; step <= 10; step++) {
    const toned = channels.map(c => Math.round(c + ((dark ? 255 : 0) - c) * step / 10))
    const linear = toned.map(c => c <= 10 ? c / 3294.6 : ((c / 255 + .055) / 1.055) ** 2.4)
    const luminance = .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!
    if (dark ? luminance >= .33 : luminance <= .17) return 'rgb(' + toned.join(' ') + ')'
  }
  return color
}

function syncAccent(color: string) {
  const body = document.body
  if (color.toLowerCase() === defaults.color) {
    for (const token of ACCENT_TOKENS) body.style.removeProperty(token)
    return
  }
  const dark = body.hasAttribute('data-ds-dark-theme')
  const tone = accentTone(color, dark)
  const hover = `color-mix(in srgb, ${tone} 88%, ${dark ? 'white' : 'black'})`
  body.style.setProperty('--dsw-alias-brand-primary', tone)
  body.style.setProperty('--dsw-alias-button-primary-fill', tone)
  body.style.setProperty('--dsw-alias-button-primary-hover', hover)
  body.style.setProperty('--dsw-alias-state-business-primary', tone)
  body.style.setProperty('--dsw-alias-link', tone)
  body.style.setProperty('--dsw-alias-brand-primary-new-colorprimary-new-color', tone)
  body.style.setProperty('--dsw-alias-border-selected', tone)
  // 选中行、选中项的淡底跟着主题色走，配比同 palette.ts 的强调色淡底（浅色与白相混 5%，深色与浮层相混 16%）。
  body.style.setProperty('--dsw-alias-state-business-tertiary', dark
    ? `color-mix(in srgb, ${tone} 16%, var(--dsw-alias-bg-layer-1))`
    : `color-mix(in srgb, ${tone} 5%, white)`)
}

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance)
  useLayoutEffect(() => {
    const stopTheme = applyThemeScheme(appearance.scheme)
    syncAccent(appearance.color)
    const media = appearance.scheme === 'system' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null
    const onMediaChange = () => syncAccent(appearance.color)
    media?.addEventListener('change', onMediaChange)
    return () => {
      stopTheme()
      media?.removeEventListener('change', onMediaChange)
    }
  }, [appearance.scheme, appearance.color])
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(appearance)) } catch { /* 本标签页仍保持当前外观设置。 */ }
  }, [appearance])
  return { appearance, change: (patch: Partial<Appearance>) => setAppearance(previous => ({ ...previous, ...patch })) }
}

export function AppearanceSettings({ open, setOpen, appearance, change }: {
  open: boolean; setOpen(value: boolean): void; appearance: Appearance; change(patch: Partial<Appearance>): void
}) {
  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      title="主题设置"
      closeLabel="关闭主题设置"
      width="min(360px, 92vw)"
      className="appearance-drawer"
      footer={<Button variant="outline" onClick={() => change(defaults)}>恢复默认</Button>}
    >
      <div className="appearance-options">
        <fieldset><legend>颜色模式</legend><div className="appearance-choices">
          {schemes.map(({ value, name, Icon }) => <label key={value}>
            <input type="radio" name="scheme" checked={appearance.scheme === value} onChange={() => change({ scheme: value })} />
            <Icon size={19} />{name}
          </label>)}
        </div></fieldset>
        <fieldset><legend>主题色</legend><div className="color-options">
          {colors.map(([name, color]) => <button key={color} type="button" aria-label={name} title={name}
            aria-pressed={appearance.color.toLowerCase() === color} style={{ backgroundColor: color }} onClick={() => change({ color })}>
            {appearance.color.toLowerCase() === color && <Check size={16} />}
          </button>)}
        </div><label className="custom-color">自定义颜色<input type="color" value={appearance.color} onChange={e => change({ color: e.target.value })} /></label></fieldset>
        <fieldset><legend>侧栏样式</legend><div className="appearance-choices">
          {variants.map(({ value, name }) => <label key={value}>
            <input type="radio" name="sidebar" checked={appearance.variant === value} onChange={() => change({ variant: value })} />
            <span aria-hidden="true" className={'layout-sample ' + value}><i /><i /></span>{name}
          </label>)}
        </div></fieldset>
      </div>
    </Drawer>
  )
}
