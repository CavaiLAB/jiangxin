/**
 * 账号菜单里的几个图标。DSH 的图标里没有「切换」「退出」，这里照 DSH 图标的线条画（24 格、1.7 线宽、圆头）。
 */
import type { ReactNode } from 'react'

/**
 * 线条图标的外壳。
 * @param props.size 边长（像素）。
 * @param props.children 图形。
 * @returns 图标。
 */
function Outline({ size, children }: { size: number; children: ReactNode }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

/** 切换工作空间：两道相反的箭头。 */
export function SwapIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Outline size={size}><path d="M5 8h13l-3.5-3.5M19 16H6l3.5 3.5" /></Outline>
}

/** 打开管理端：在外面打开。 */
export function ExternalIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Outline size={size}><path d="M14 4.5h5.5V10M19.5 4.5 11 13" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Outline>
}

/** 退出登录：从门里出去。 */
export function SignOutIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Outline size={size}><path d="M9.5 20.5H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h3.5" /><path d="m15.5 16.5 4.5-4.5-4.5-4.5" /><path d="M20 12H9.5" /></Outline>
}

/** 没登录时的头像：一个人。 */
export function UserIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Outline size={size}><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></Outline>
}

/** 账号行右边：上下两个箭头，表示点开有菜单。 */
export function UpDownIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Outline size={size}><path d="m7 15 5 5 5-5M7 9l5-5 5 5" /></Outline>
}
