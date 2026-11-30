import { useEffect, useLayoutEffect, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@jx/ui-kit/standalone'

export const schemes = [
  { value: 'system', name: '跟随系统', Icon: Monitor },
  { value: 'light', name: '浅色', Icon: Sun },
  { value: 'dark', name: '深色', Icon: Moon },
] as const
const variants = [{ value: 'floating', name: '悬浮' }, { value: 'inset', name: '内嵌' }, { value: 'standard', name: '标准' }] as const
const colors = [
  ['火山蓝', '#2364ff'], ['靛蓝', '#5856cf'], ['紫色', '#8254ce'], ['青色', '#0b8295'],
  ['绿色', '#178353'], ['金色', '#aa7106'], ['橙色', '#c35b0b'], ['匠心红', '#bd3f2b'],
] as const
export type Appearance = {
  scheme: typeof schemes[number]['value']
  variant: typeof variants[number]['value']
  color: string
  collapsed: boolean
}
const defaults: Appearance = { scheme: 'system', variant: 'floating', color: '#2364ff', collapsed: false }
const key = 'jx.console.appearance.v1'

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

// Keep both the accent text on each surface and the primary button label readable.
function accentTone(color: string, dark: boolean) {
  if (color.toLowerCase() === defaults.color) return dark ? '#85a9ff' : defaults.color
  const channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16))
  for (let step = 0; step <= 10; step++) {
    const toned = channels.map(c => Math.round(c + ((dark ? 255 : 0) - c) * step / 10))
    const linear = toned.map(c => c <= 10 ? c / 3294.6 : ((c / 255 + .055) / 1.055) ** 2.4)
    const luminance = .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!
    if (dark ? luminance >= .33 : luminance <= .17) return 'rgb(' + toned.join(' ') + ')'
  }
  return color
}

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance)
  useLayoutEffect(() => {
    const root = document.documentElement
    if (appearance.scheme === 'system') delete root.dataset.theme
    else root.dataset.theme = appearance.scheme
    root.style.setProperty('--console-accent-light', accentTone(appearance.color, false))
    root.style.setProperty('--console-accent-dark', accentTone(appearance.color, true))
  }, [appearance.scheme, appearance.color])
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(appearance)) } catch { /* Appearance still applies in this tab. */ }
  }, [appearance])
  return { appearance, change: (patch: Partial<Appearance>) => setAppearance(previous => ({ ...previous, ...patch })) }
}

export function AppearanceSettings({ open, setOpen, appearance, change }: {
  open: boolean; setOpen(value: boolean): void; appearance: Appearance; change(patch: Partial<Appearance>): void
}) {
  return <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent placement="right" className="appearance-drawer" closeLabel="关闭主题设置">
      <DialogHeader><DialogTitle>主题设置</DialogTitle></DialogHeader>
      <div className="appearance-options">
        <fieldset><legend>颜色模式</legend><div className="appearance-choices">
          {schemes.map(({ value, name, Icon }) => <label key={value}>
            <input type="radio" name="scheme" checked={appearance.scheme === value} onChange={() => change({ scheme: value })} />
            <Icon size={19} />{name}
          </label>)}
        </div></fieldset>
        <fieldset><legend>主题色</legend><div className="color-options">
          {colors.map(([name, color]) => <button key={color} type="button" aria-label={name} title={name}
            aria-pressed={appearance.color === color} style={{ backgroundColor: color }} onClick={() => change({ color })}>
            {appearance.color === color && <Check size={16} />}
          </button>)}
        </div><label className="custom-color">自定义颜色<input type="color" value={appearance.color} onChange={e => change({ color: e.target.value })} /></label></fieldset>
        <fieldset><legend>侧栏样式</legend><div className="appearance-choices">
          {variants.map(({ value, name }) => <label key={value}>
            <input type="radio" name="sidebar" checked={appearance.variant === value} onChange={() => change({ variant: value })} />
            <span aria-hidden="true" className={'layout-sample ' + value}><i /><i /></span>{name}
          </label>)}
        </div></fieldset>
      </div>
      <DialogFooter><Button variant="outline" onClick={() => change(defaults)}>恢复默认</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}
