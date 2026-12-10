import type { CSSProperties, ReactNode } from 'react'

/**
 * 控制台与「智搭」自然语言低代码生成表单的统一载体与间距基准规范。
 *
 * 1. 三类标准表单载体（popupType）：
 *    - `modal`（普通居中弹窗）：默认单列 `600px`、双列/选择器 `800px`、大型向导 `1000px`；
 *      顶栏高度 `60px`（内边距 `16px 24px`），单列表单正文内边距 `20px 50px 0`（利用末尾表单项 `20px` 行距自然衔接底栏），
 *      多列表单正文内边距 `20px 28px 0`，底栏内边距 `12px 20px`（按钮间距 `10px`）。
 *    - `drawer`（右侧滑出抽屉）：单列 `600px`、双列 `840px`、矩阵配置 `960px`；
 *      顶栏 `60px`（`16px 24px`），正文 `20px 28px`，吸底操作栏 `60px`（`12px 28px`）。
 *    - `fullScreen`（全屏表单弹层）：顶栏 `60px`（`0 24px`，标题在左、主次动作按钮在右），
 *      正文居中限宽 `1120px`（`margin: 0 auto`，内边距 `24px 32px`）。
 *
 * 2. 24 栅格与表单项间距节奏：
 *    - 标准栅格：`24` 列（单列 `span=24`，双列 `span=12`，三列 `span=8`，四列 `span=6`）。
 *    - 列间距（`gutter`）：`16px`（双列水平标签表单并排时为 `24px`）。
 *    - 行间距（`itemGap`）：标准表单项纵向间距 `20px`；紧凑检索栏模式 `10px`。
 *    - 标签区（`label`）：默认右对齐、无冒号；系统管理表单 `90px`，智搭业务生成表单默认 `100px`，标签与控件间距 `12px`。
 */
export const FORM_LAYOUT_STANDARD = {
  carriers: {
    modal: {
      widths: { confirm: 460, sm: 600, md: 800, xl: 1000 },
      headerHeight: 60,
      headerPadding: '16px 24px',
      singleColBodyPadding: '20px 50px 0',
      multiColBodyPadding: '20px 28px 0',
      footerPadding: '12px 20px',
      footerGap: 10,
    },
    drawer: {
      widths: { md: 600, lg: 840, xl: 960 },
      headerHeight: 60,
      headerPadding: '16px 24px',
      bodyPadding: '20px 28px',
      footerHeight: 60,
      footerPadding: '12px 28px',
    },
    fullScreen: {
      defaultWidth: '100%',
      centeredMaxWidth: 1120,
      headerHeight: 60,
      headerPadding: '0 24px',
      bodyPadding: '24px 32px',
    },
  },
  grid: {
    columns: 24,
    colGutter: 16,
    horizontalPairGutter: 24,
    itemGap: 20,
    compactItemGap: 10,
  },
  label: {
    defaultPosition: 'right' as 'right' | 'left' | 'top',
    systemLabelWidth: 90,
    generatorLabelWidth: 100,
    gap: 12,
    colon: false,
  },
  control: {
    height: 34,
  },
} as const

export type FormColSpan = 6 | 8 | 12 | 16 | 18 | 24

export function FormGrid({
  children,
  gutter = FORM_LAYOUT_STANDARD.grid.colGutter,
  itemGap = FORM_LAYOUT_STANDARD.grid.itemGap,
  labelWidth = FORM_LAYOUT_STANDARD.label.generatorLabelWidth,
  labelPosition = FORM_LAYOUT_STANDARD.label.defaultPosition,
}: {
  children: ReactNode
  gutter?: number
  itemGap?: number
  labelWidth?: number
  labelPosition?: 'right' | 'left' | 'top'
}) {
  const style = {
    '--jx-form-col-gutter': `${gutter}px`,
    '--jx-form-item-gap': `${itemGap}px`,
    '--jx-form-label-width': `${labelWidth}px`,
  } as CSSProperties
  return (
    <div className="jx-form-grid-24" data-label-pos={labelPosition} style={style}>
      {children}
    </div>
  )
}

export function FormCol({
  span = 24,
  children,
}: {
  span?: FormColSpan
  children: ReactNode
}) {
  return (
    <div className="jx-form-col" style={{ '--jx-col-span': span } as CSSProperties}>
      {children}
    </div>
  )
}
