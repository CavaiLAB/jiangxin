/** 页面、抽屉、弹窗共用的常量和类型。 */
import type { TagTone } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { RepoInfo } from '../core/model.ts'
import type { TasksApi } from './api.ts'
import type { DevTasksKey } from './locales.ts'

/** 匠心页面范围的类名（见 @jx/brand-theme）：页面根元素、抽屉和弹窗各自带上。 */
export const SURFACE = 'jx-surface'

/** 「交给 Agent」的结果：在仓库对应的工作区开了会话、退到默认做法、开不了。 */
export type HandOff = 'workspace' | 'default' | 'unavailable'

/** 「打开任务文件」的结果。 */
export type OpenResult = 'opened' | 'unavailable' | 'failed'

/** 这台浏览器里记东西（署名、上次选的仓库）。读写失败当没有。 */
export interface Memory {
  get(key: string): string | undefined
  set(key: string, value: string): void
}

/** 注册时交给页面的东西。 */
export interface DevTasksInjected {
  api: TasksApi
  /** 已完成一列最多显示几个。 */
  doneLimit: number
  /** 在仓库对应的工作区开新会话，提示词写进输入框。 */
  handToAgent: (repo: RepoInfo, prompt: string) => HandOff
  /** 在宿主上用系统默认的应用打开文件。 */
  openFile: (path: string) => Promise<OpenResult>
  /** 复制文字。 */
  copyText: (text: string) => Promise<boolean>
  memory: Memory
}

/** 页面的全部属性。 */
export type DevTasksPageProps = PropsLocale<'jx.dev-tasks'> & InjectFace<DevTasksInjected>

/** 翻译函数。 */
export type Translate = DevTasksPageProps['t']

/** 记在浏览器里的键。 */
export const MEMORY = { actor: 'jx.dev-tasks.actor', repo: 'jx.dev-tasks.repo' } as const

/** 各优先级的标签色调。 */
export const PRIORITY_TONE: Record<string, TagTone> = { P0: 'danger', P1: 'warning', P2: 'neutral' }

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 「开发任务」插件的文字。 */
    'jx.dev-tasks': DevTasksKey
  }
}
