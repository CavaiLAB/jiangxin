/**
 * 匠心的配色，全部集中在这个文件里。
 *
 * 这是落地实验的配色：缺省主色是蓝色（浅色 #1664FF、深色 #73A2FF），中性色只取 DSH 的 neutral-bluish 色阶。
 * 匠心红 #BD3F2B（取自 logo 的龙虾）留作管理端可选的主题色。
 * 每组「文字 / 底色」的对比度见 tests/contrast.test.ts。
 *
 * 做法：不新增主题，只在 DSH 的深浅两套主题上各叠一层变量覆盖（ctx.theme.overrideTokens）。
 * 所以用户在「设置 → 外观」里选浅色、深色、跟随系统，匠心的颜色都跟着走。
 * 每个变量必须同时给出浅色和深色两个值，这是 DSH 接口的硬性要求。
 */

/**
 * 主色：蓝色。浅色主题用 600，深色主题用 400；悬停和淡底照「主色与黑、白、底色相混」的推法算出来，
 * 写成定值是为了让对比度测试能逐条验证。
 */
export const BLUE = {
  50: '#F3F7FF', // 600 与白相混 5%：强调色淡底（选中行、计划模式按钮的底）
  300: '#84ADFF', // 400 与白相混 88%：深色主题主按钮悬停、提示条里的操作文字
  400: '#73A2FF', // 深色主题的主色
  600: '#1664FF', // 浅色主题的主色
  700: '#1358E0', // 600 与黑相混 88%：浅色主题主按钮悬停、进行中的文字
  900: '#303747', // 400 与深色浮层 #232324 相混 16%：深色主题的强调色淡底
} as const

/** 匠心红：取自龙虾。现在只留作管理端可选的主题色（apps/console/admin/src/appearance.tsx）。 */
export const RED = {
  600: '#BD3F2B',
} as const

/** 一个变量在浅色、深色两套主题下的值。 */
export interface TokenModes {
  readonly light: string
  readonly dark: string
}

/**
 * 叠在 DSH 主题上的变量覆盖。键是 DSH 的语义变量名。
 *
 * DSH 原来的强调色是它自己的蓝（--dsw-static-deepseek-*），主按钮是黑白。
 * 这里把强调色、主按钮和选中边框都换成匠心的主色蓝；次要文字和第三级文字按 DSH 的色阶各加深一档，
 * 背景和边框不动。没有换的：--dsw-alias-chart-messages（用量图表里「消息」这一组数据的颜色），
 * 那是数据系列的配色，跟别的系列要分得开，不算品牌色。
 */
export const BRAND_TOKENS: Readonly<Record<string, TokenModes>> = {
  // 主按钮、开关的开启态、复选框的勾选色。
  // 浅色主题上面是白字（对比 4.88），深色主题上面是墨色字（对比 7.51）。
  '--dsw-alias-brand-primary': { light: BLUE[600], dark: BLUE[400] },
  '--dsw-alias-button-primary-fill': { light: BLUE[600], dark: BLUE[400] },
  '--dsw-alias-button-primary-hover': { light: BLUE[700], dark: BLUE[300] },

  // 强调色：发送按钮、焦点环、选中的页签、输入光标、标签。既当文字用也当底色用。
  '--dsw-alias-state-business-primary': { light: BLUE[600], dark: BLUE[400] },
  // 强调色的浅底：选中行、提及的底色、首页的「预览版」徽标、计划模式按钮的底（上面是强调色文字）。
  '--dsw-alias-state-business-tertiary': { light: BLUE[50], dark: BLUE[900] },
  '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: BLUE[600], dark: BLUE[400] },
  // 首页「预览版」徽标上的字：主色回到蓝色，浅色深色都写回 DSH 自己的值。
  '--dsw-alias-label-primary-bluish': { light: 'var(--dsw-static-blue-900)', dark: 'var(--dsw-static-neutral-bluish-50)' },

  // 链接。
  '--dsw-alias-link': { light: BLUE[600], dark: BLUE[400] },

  // 信息按钮（白字）。深色主题下也用浅色主题的主色，保证白字对比度不低于 4.5。
  '--dsw-alias-button-info-fill': { light: BLUE[600], dark: BLUE[600] },
  '--dsw-alias-button-info-hover': { light: BLUE[700], dark: BLUE[700] },
  // 提示条里的操作文字（提示条在两套主题下都是深色底）。
  '--dsw-alias-toast-action': { light: BLUE[300], dark: BLUE[300] },

  // 「深度思考中」这类进行中的文字和它的流光。
  '--dsw-alias-label-deep-diving': { light: BLUE[700], dark: BLUE[400] },
  '--dsw-alias-label-deep-diving-shimmer': { light: BLUE[400], dark: BLUE[300] },
  // 轨迹视图里当前轮次的高亮。
  '--dsw-alias-trajectory-accent': { light: BLUE[600], dark: BLUE[400] },

  // 选中的选项卡片的边框（如「设置 → 外观」里选中的那张）：跟主色走。非文字元素，对底色不低于 3。
  '--dsw-alias-border-selected': { light: BLUE[600], dark: BLUE[400] },

  // 用户消息气泡、左侧栏当前项：主色回到蓝色，写回 DSH 自己的淡蓝（浅色）和中性灰（深色）。
  '--dsw-specific-bubble': { light: 'var(--dsw-static-deepseek-50)', dark: 'var(--dsw-static-neutral-bluish-850)' },
  '--dsw-specific-bubble-highlight': { light: 'var(--dsw-static-deepseek-200)', dark: 'var(--dsw-static-neutral-bluish-750)' },
  '--dsw-specific-sidebar-nav-item-active-accent': { light: 'var(--dsw-static-deepseek-100)', dark: 'var(--dsw-static-neutral-bluish-800)' },

  // 中性文字：只取 DSH 的 neutral-bluish 色阶，不新造灰色。
  // 次要文字（字段名、说明）：浅色从 700 加深到 750；深色保持 DSH 的 300。
  '--dsw-alias-label-secondary': { light: 'var(--dsw-static-neutral-bluish-750)', dark: 'var(--dsw-static-neutral-bluish-300)' },
  // 第三级文字（小字、提示、计数）：浅色从 600 加深到 700；深色保持 DSH 的 400。
  '--dsw-alias-label-tertiary': { light: 'var(--dsw-static-neutral-bluish-700)', dark: 'var(--dsw-static-neutral-bluish-400)' },
}

/**
 * 占位文字。DSH 的输入框占位用 --dsw-alias-label-dimmed（浅色 neutral-bluish-200，对白底只有 1.26），
 * 但这个变量在 DSH 自带界面里大半用在禁用态的文字上（模型选择、访问模式、轨迹工具栏、图标按钮等）。
 * 整体覆盖会把禁用态也加深，所以不放进 BRAND_TOKENS，只在匠心自己的页面范围里把它指到第三级文字：
 *   - 管理端、认证页：整页都是匠心的，生成到 brand-palette.css 的 body 上；
 *   - 工作区：只罩匠心自己的插件页和它的弹层（overrides.global.css 里的 .jx-surface）。
 */
export const SCOPED_TOKENS: Readonly<Record<string, string>> = {
  '--dsw-alias-label-dimmed': 'var(--dsw-alias-label-tertiary)',
}

/**
 * 要检查对比度的「文字色 / 底色」组合，tests/contrast.test.ts 逐条验证。
 * min 是 WCAG 2 的门槛：正文 4.5，图标和大字 3。
 */
export const CONTRAST_PAIRS: readonly {
  readonly name: string
  readonly mode: 'light' | 'dark'
  readonly text: string
  readonly background: string
  readonly min: number
}[] = [
  // DSH 的中性色（出处：ui-theme/src/styles/design-platform.css）：
  // 浅色页面底 #FFFFFF，匠心页面的浅灰底 neutral-bluish-55 #F5F7FA，深色页面底 rgb(21,21,23)，深色浮层 rgb(35,35,36)，墨色 rgb(15,17,21)。
  { name: '主按钮：白字 / 主色', mode: 'light', text: '#FFFFFF', background: BLUE[600], min: 4.5 },
  { name: '主按钮悬停：白字 / 深蓝', mode: 'light', text: '#FFFFFF', background: BLUE[700], min: 4.5 },
  { name: '主按钮：墨色字 / 浅蓝', mode: 'dark', text: '#0F1115', background: BLUE[400], min: 4.5 },
  { name: '主按钮悬停：墨色字 / 更浅的蓝', mode: 'dark', text: '#0F1115', background: BLUE[300], min: 4.5 },
  { name: '强调色文字 / 白底', mode: 'light', text: BLUE[600], background: '#FFFFFF', min: 4.5 },
  { name: '强调色文字 / 浅灰页面底', mode: 'light', text: BLUE[600], background: '#F5F7FA', min: 4.5 },
  { name: '强调色文字 / 强调色浅底', mode: 'light', text: BLUE[600], background: BLUE[50], min: 4.5 },
  { name: '强调色文字 / 深色页面底', mode: 'dark', text: BLUE[400], background: '#151517', min: 4.5 },
  { name: '强调色文字 / 深色浮层', mode: 'dark', text: BLUE[400], background: '#232324', min: 4.5 },
  { name: '强调色文字 / 强调色深底', mode: 'dark', text: BLUE[400], background: BLUE[900], min: 4.5 },
  { name: '发送按钮：白色图标 / 主色', mode: 'light', text: '#FFFFFF', background: BLUE[600], min: 3 },
  { name: '链接 / 白底', mode: 'light', text: BLUE[600], background: '#FFFFFF', min: 4.5 },
  { name: '链接 / 深色页面底', mode: 'dark', text: BLUE[400], background: '#151517', min: 4.5 },
  { name: '信息按钮：白字 / 主色', mode: 'light', text: '#FFFFFF', background: BLUE[600], min: 4.5 },
  { name: '信息按钮：白字 / 主色（深色主题）', mode: 'dark', text: '#FFFFFF', background: BLUE[600], min: 4.5 },
  { name: '进行中文字 / 白底', mode: 'light', text: BLUE[700], background: '#FFFFFF', min: 4.5 },
  { name: '进行中文字 / 深色页面底', mode: 'dark', text: BLUE[400], background: '#151517', min: 4.5 },
  { name: '选中边框 / 白底', mode: 'light', text: BLUE[600], background: '#FFFFFF', min: 3 },
  { name: '选中边框 / 深色页面底', mode: 'dark', text: BLUE[400], background: '#151517', min: 3 },
  { name: '选中边框 / 深色浮层', mode: 'dark', text: BLUE[400], background: '#232324', min: 3 },
  // DSH 设置弹窗的深色底实测是 rgb(44,44,46)（「设置 → 外观」的选中卡片画在它上面）。
  { name: '选中边框 / DSH 设置弹窗的深色底', mode: 'dark', text: BLUE[400], background: '#2C2C2E', min: 3 },
  // DSH 浅色主题里 deepseek-50 是 rgb(237,243,254)，blue-900 是 rgb(14,48,116)。
  { name: '正文墨色 / 用户气泡浅底', mode: 'light', text: '#0F1115', background: '#EDF3FE', min: 4.5 },
  { name: '「预览版」徽标：深蓝字 / 强调色浅底', mode: 'light', text: '#0E3074', background: BLUE[50], min: 4.5 },
  // DSH 深色主题里 neutral-bluish-50 是 rgb(249,250,251)。
  { name: '「预览版」徽标：近白字 / 强调色深底', mode: 'dark', text: '#F9FAFB', background: BLUE[900], min: 4.5 },
  // 中性文字（neutral-bluish-750 #43454A、700 #61666B、300 #CFD3D6、400 #ADB2B8）。
  { name: '次要文字 / 白卡片', mode: 'light', text: '#43454A', background: '#FFFFFF', min: 4.5 },
  { name: '次要文字 / 浅灰页面底', mode: 'light', text: '#43454A', background: '#F5F7FA', min: 4.5 },
  { name: '小字与占位 / 白卡片', mode: 'light', text: '#61666B', background: '#FFFFFF', min: 4.5 },
  { name: '小字与占位 / 浅灰页面底', mode: 'light', text: '#61666B', background: '#F5F7FA', min: 4.5 },
  { name: '次要文字 / 深色卡片', mode: 'dark', text: '#CFD3D6', background: '#232324', min: 4.5 },
  { name: '小字与占位 / 深色卡片', mode: 'dark', text: '#ADB2B8', background: '#232324', min: 4.5 },
  { name: '小字与占位 / 深色页面底', mode: 'dark', text: '#ADB2B8', background: '#151517', min: 4.5 },
]
