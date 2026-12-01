/**
 * 页面上的文字。DSH 的规矩：界面上的字都放进词典，按命名空间注册，中文、英文各一份；
 * 组件里不写死任何字，用 t('键') 取（见 index.tsx 的 ctx.locale.register 和 HandoverPage.tsx）。
 * 界面跟着 DSH 的语言设置切换。
 */

/** 词典的命名空间，归这个插件所有。 */
export const NS = 'jx.hello-plugin'

/** 中文。键的名字就是 t() 的参数；{名字} 是填进去的值。 */
export const zh = {
  'panel': '班次交接',
  'title': '班次交接记录',
  'description': '快速上手的示例插件。记录由插件自己的后端接口提供，放在内存里，DSH 重启就回到初始的三条。',
  'refresh': '刷新',
  'form.shift': '班次',
  'shift.morning': '早班',
  'shift.middle': '中班',
  'shift.night': '夜班',
  'form.handoverBy': '交接人',
  'form.handoverBy.placeholder': '交班的人',
  'form.content': '交接事项',
  'form.content.placeholder': '设备状态、没做完的活、下一班要留意的事',
  'form.required': '这一项要填',
  'form.submit': '新增',
  'column.createdAt': '记录时间',
  'column.shift': '班次',
  'column.handoverBy': '交接人',
  'column.content': '交接事项',
  'table.label': '交接记录',
  'table.loading': '正在读取交接记录…',
  'table.empty': '还没有交接记录',
  'table.selectAll': '选择全部记录',
  'table.selectRow': '选择第 {index} 行',
  'table.sortBy': '按{title}排序',
  'error.load': '读取交接记录失败：{reason}',
  'error.save': '没有保存上：{reason}',
  // 不是界面上的字：记录时间按它选日期的写法。
  'date.locale': 'zh-CN',
} as const

/** 这个命名空间里的键。 */
export type MessageKey = keyof typeof zh

/** 英文。键和中文一一对应，少一个类型检查就会报错。 */
export const en: Record<MessageKey, string> = {
  'panel': 'Shift handover',
  'title': 'Shift handover log',
  'description': 'Quickstart example plugin. Records come from the plugin’s own endpoint and live in memory; restarting DSH brings back the first three.',
  'refresh': 'Refresh',
  'form.shift': 'Shift',
  'shift.morning': 'Morning',
  'shift.middle': 'Middle',
  'shift.night': 'Night',
  'form.handoverBy': 'Handed over by',
  'form.handoverBy.placeholder': 'Who is handing over',
  'form.content': 'Notes',
  'form.content.placeholder': 'Equipment status, unfinished work, what the next shift should watch',
  'form.required': 'Required',
  'form.submit': 'Add',
  'column.createdAt': 'Recorded at',
  'column.shift': 'Shift',
  'column.handoverBy': 'Handed over by',
  'column.content': 'Notes',
  'table.label': 'Handover records',
  'table.loading': 'Loading handover records…',
  'table.empty': 'No handover records yet',
  'table.selectAll': 'Select all records',
  'table.selectRow': 'Select row {index}',
  'table.sortBy': 'Sort by {title}',
  'error.load': 'Could not load handover records: {reason}',
  'error.save': 'Not saved: {reason}',
  'date.locale': 'en-US',
}

// 告诉 DSH 的类型：这个命名空间有哪些键，t() 的参数写错了类型检查会报出来。
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'jx.hello-plugin': MessageKey
  }
}
