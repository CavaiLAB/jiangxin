# @jx/ui-kit

匠心统一的界面组件库。DSH 自带的控件（按钮、输入框、菜单、弹窗、标签、分段页签等）直接使用 `@deepseek-ai/dsh-client-ui-primitives`；这里只补齐 DSH 没有的业务基础组件（shadcn 生成的 `src/ui/`，底下是 Base UI，样式是带 `jx:` 前缀的 Tailwind，以及手写的 CSS Modules 组件：`Drawer`、`DataTable`、`Field` 一组、`PasswordInput`、`Notice`、`Spinner`、`Separator`）。

全部前端（DSH 插件、管理端、认证页）共用这一套基于 `--dsw-*` 语义变量的组件，不再另维护独立于 DSH 的第二套组件或 `--jx-*` 变量表。

这是**源码库，不是 DSH 插件**。用它的 DSH 插件通过 `@jx/plugin-build`（`jx-dsh-plugin-build`）将实际用到的组件打进自己的 `lib/client.js`，独立 Web 宿主（`apps/console`）由 Vite 打包。

## 里面有什么

| 路径 | 内容 |
|---|---|
| `src/ui/` | shadcn 生成、适配过的基础组件。对外导出带搜索的单选和多选选择器（`Combobox` 一组，多选用 `ComboboxChips`、`ComboboxChip`、`ComboboxChipsInput`、`ComboboxValue` 和 `useComboboxAnchor`）、下拉选择（`Select` 一组）、日期选择（`DatePicker`，外壳是手写的，里面是生成的浮层和日历）、单选组（`RadioGroup`、`RadioGroupItem`）、多行输入（`Textarea`）。按钮、输入框、输入组、浮层、日历只给这几个组件内部用，不导出 |
| `src/drawer/` | 抽屉 `Drawer`：DSH 的 `Modal`（`headless`）加定位的样式 |
| `src/data-table/` | 数据表格 `DataTable`（手写，CSS Modules，支持排序、选择、按行禁用勾选 `isRowSelectable`、受控分页 `DataTablePagination`） |
| `src/field/` | 表单字段排版件（`FieldGroup`、`Field`、`FieldLabel`、`FieldDescription`、`FieldError`、`FieldSeparator`），CSS Modules + `--dsw-*` 变量 |
| `src/password-input/` | 密码框 `PasswordInput`：包装 DSH `Input`，带显示切换（`aria-pressed`）和大写锁定提示 |
| `src/notice/` | 语义提示条（`Notice`、`NoticeTitle`、`NoticeDescription`），支持 `neutral`、`danger`、`warning`、`success` |
| `src/spinner/` | 加载指示器 `Spinner`，尊重 `prefers-reduced-motion` |
| `src/separator/` | 分隔线 `Separator`（水平/垂直） |
| `src/lib/` | 弹层的落脚容器 `PortalContainerProvider`、层级 `LAYER`、照 DSH 的输入框和菜单量出来的公共类名（`field.ts`） |
| `src/styles/jx.tailwind.css` | Tailwind 的入口，按 DSH 的规矩改过，见下面「样式入口」 |
| `src/css-modules.d.ts` | 样式和图片的类型声明，用它的插件包要引进自己的 `tsconfig` |
| `components.json` | shadcn 命令行的配置：风格 `base-nova`、类名前缀 `jx`、生成到 `src/ui/` |
| `tools/shadcn-add.mjs`、`tools/adapt-generated.mjs` | 加组件：调 shadcn 命令行生成，再做机械的适配（`pnpm run ui:add`、`pnpm run ui:adapt`） |
| `tools/react18-refs.mjs` | 找出在 React 18 上收不到 ref 的组件，并给出改法 |
| `tests/` | 单测（`node --test` + Vitest 渲染测试），见「检查」 |
| `NOTICE.md` | 生成的代码和打进插件包的依赖各自的许可 |

## 在插件或应用里用

在仓库根的 pnpm 工作区里直接通过 `workspace:*` 依赖 `@jx/ui-kit`（DSH 插件另需在 `devDependencies` 引入 `@jx/plugin-build` 提供 `jx-dsh-plugin-build`，说明见 [`packages/plugin-build/README.md`](../plugin-build/README.md)）：

`tsconfig.json` 的 `include` 里加上类型声明：

```json
{ "include": ["src", "node_modules/@jx/ui-kit/src/css-modules.d.ts"] }
```

DSH 插件包不用自己装 Tailwind，也不用另跑命令：组件引入了样式入口，`jx-dsh-plugin-build` 遇到它先用 Tailwind 编译，再打进包里。独立 Web 宿主（`apps/console`）由 Vite 加载 `@jx/platform/theme.css` 与 `@jx/ui-kit/tailwind.css`。

### 基础组件

```tsx
import { DatePicker, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, zhCN } from '@jx/ui-kit'

const items = [{ value: 'all', label: '全部车间' }, { value: 'weld', label: '焊装车间' }]

<Select items={items} value={workshop} onValueChange={setWorkshop}>
  <SelectTrigger aria-label="车间" className="jx:w-36">
    <SelectValue />
  </SelectTrigger>
  <SelectContent>
    {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
  </SelectContent>
</Select>

<DatePicker value={date} onValueChange={setDate} locale={zhCN} placeholder="不限" aria-label="上次保养" />
```

要点：

- **用法和 shadcn 的文档一样**，属性就是 Base UI 对应组件的属性。`Select`、`Combobox` 给了 `items`，选中的值才会显示成对应的 `label`。`DatePicker` 是这里自己包的：`value` 是 `Date` 或 `null`；`locale` 决定日历的语言（本包导出 `zhCN`、`enUS`）；`formatDate` 决定按钮上怎么写日期。
- **日期选择的名字。** `aria-label` 给的是字段名，组件把按钮上显示的字接在后面，拼好放到按钮的 `aria-label` 上：上面的例子读屏听到的是「上次保养 2026/11/18」，没选时是「上次保养 不限」。所以占位文字要写成接在字段名后面读得通的样子。按钮上显示的字已经带着字段名时（比如页面上没有标签的筛选，按钮上写「上次保养：不限」），不用给 `aria-label`，名字就是按钮上的字。用 `<label htmlFor>` 关联的，也要把标签的文字传给 `aria-label`：只靠 label 关联，名字里只有标签、听不到日期。也可以给 `aria-labelledby`（写着字段名的元素的 id），组件同样把日期接在后面，但有的检查工具不认 `aria-labelledby`。
- **调宽度、间距，给组件传 `jx:` 开头的类名**（`className="jx:w-52"`）。组件内部用 `cn` 合并类名，传进去的会替换掉组件自己的同类类名。用 CSS Modules 的类名改同一个属性，谁赢要看两份样式表注入的先后，靠不住。插件自己的布局照旧用 CSS Modules，`jx:` 类名只写在传给本包组件的 `className` 上。
- **放进 DSH 的弹窗或抽屉时**，照下面「放进 DSH 弹窗的两条规矩」做。
- 文字都由调用方给：占位文字、读屏用的名字、空列表的提示。

完整用法见 `plugins/enterprise-workbench/src/client/WorkbenchFilters.tsx`：页面上的快捷筛选、抽屉里的「更多筛选」、DSH 弹窗里的导出选项。

### 带搜索的单选选择器

下面的类别筛选由调用方保存选中值。输入框和两个图标按钮各有自己的读屏名字。列表默认按输入框的外框定位，与外框同宽、左边对齐，相隔 4px；需要换锚点时才给 `ComboboxContent` 传 `anchor`。

```tsx
import { useState } from 'react'
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from '@jx/ui-kit'

function CategoryFilter({ categories }: { categories: string[] }) {
  const [category, setCategory] = useState<string | null>(null)

  return (
    <Combobox items={categories} value={category} onValueChange={setCategory}>
      <ComboboxInput aria-label="类别" triggerLabel="展开类别列表" showClear clearLabel="清除已选类别" />
      <ComboboxContent>
        <ComboboxList aria-label="类别">
          {(item: string) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
```

- `showTrigger` 默认为 `true`，必须传 `triggerLabel`。显式写 `showTrigger={false}` 时可以省略名字。
- `showClear` 默认为 `false`，可以省略 `clearLabel`。启用 `showClear` 时必须传 `clearLabel`；有选中值时，清除按钮出现在展开按钮的位置。开关由布尔变量控制时，也要传对应的名字。

**只用键盘清空选择。** 清除按钮沿用 Base UI 的 `tabIndex=-1`，Tab 会跳过它。用 Tab 进入已有选中项的输入框，全选文字后按退格键，或逐字退格直到删空，两种操作都会清除选择，`onValueChange` 在删空时收到一次 `null`。在列表原本收起时，全选后一次删空，列表仍收起；逐字退格时，剩余文字会打开搜索列表，最后一个字删掉后列表仍展开。

在 DSH 的 Modal 和 Drawer 中，删除文字会让焦点留在输入框。Esc 用来关闭当前层级：列表展开时先收列表，再按一次关外壳；列表已收起时一次就关外壳，焦点回到打开按钮。

### 带搜索的多选选择器

下面是受控的类别筛选。把同一个 `ref` 给外框和弹层，列表就按整个外框对齐，换行后也会跟着移动。可删除的标签必须传 `removeLabel`，其中包含对应的类别名。输入框和标签上的键盘提示也由调用方翻译。在 DSH 弹窗里，输入框即使通过 `id` 关联了可见标签，也要传同文案的 `aria-label`，这样展开列表后读屏仍能读出字段名。

```tsx
import { useState } from 'react'
import {
  Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxContent,
  ComboboxEmpty, ComboboxItem, ComboboxList, ComboboxValue, useComboboxAnchor,
} from '@jx/ui-kit'

function CategoryFilter({ categories }: { categories: string[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const anchor = useComboboxAnchor()

  return (
    <Combobox multiple items={categories} value={selected} onValueChange={setSelected}>
      <ComboboxChips ref={anchor} aria-label={selected.length ? '已选类别' : undefined}>
        <ComboboxValue>
          {(values: string[]) => values.map(value => (
            <ComboboxChip key={value} aria-label={value} removeLabel={`移除${value}`}
              aria-description="按退格键或 Delete 键移除">
              {value}
            </ComboboxChip>
          ))}
        </ComboboxValue>
        <ComboboxChipsInput aria-label="类别" placeholder={selected.length ? '' : '搜索类别'}
          aria-description={selected.length ? '光标在开头时，按左方向键进入已选类别' : undefined} />
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>没有匹配的类别</ComboboxEmpty>
        <ComboboxList aria-label="类别">
          {(category: string) => <ComboboxItem key={category} value={category}>{category}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
```

在 `Combobox` 上设 `disabled` 可以停用整个字段。校验失败时，把 `aria-invalid` 和关联错误提示的 `aria-describedby` 传给 `ComboboxChipsInput`。

设备台账的网页宿主在 100% 缩放、1 倍像素密度下，空框和只有一枚标签时均高 34px。宽 208px 的快捷筛选放入两枚类别标签后，输入区换到第二行，外框高 59px。标签直接使用 DSH 的中性 `Tag`，删除按钮的点击区域为 24×24px。

**网页宿主中的键盘操作**

| 操作 | 按键 | 焦点和结果 |
|---|---|---|
| 进入并打开 | 从车间按 Tab，再按 ↓ | Tab 到类别输入框。↓ 展开列表并高亮第一项，DOM 焦点留在输入框 |
| 搜索 | 输入文字，用 ↑ / ↓ 定位结果 | 空格会作为搜索文字输入。搜索「数控」只剩一项时，按 ↓、Enter 选中，搜索词清空，列表收起，焦点仍在输入框 |
| 选中或取消 | 搜索词为空时，在高亮项上按 Enter，再按一次 Enter | 第一次出现标签和勾，第二次移除。列表保持打开，可以继续选 |
| 关闭列表 | Esc | 列表收起，焦点仍在输入框 |
| 在 DSH 弹窗或抽屉中退出单选 | 输入框有焦点时按 Esc | 列表已收起时，一次 Esc 关闭外壳，保留已选值，焦点回到打开按钮。列表展开时，第一次 Esc 只收列表，再按一次才关外壳 |
| 到某个标签 | 空输入框按 ← 到最后一枚标签，再用 ← / → 移动 | 焦点移到相应标签，从最后一枚按 → 返回输入框 |
| 移除指定标签 | 聚焦标签后按 Delete | 两枚标签中删除第一枚，焦点落到余下那枚 |
| 移除最后一枚 | 空输入框按 Backspace | 一次按键即移除末尾标签，焦点仍在输入框 |
| 离开或返回 | Tab / Shift+Tab | 列表收起。快捷筛选中 Tab 到上次保养，Shift+Tab 从该字段回到类别输入框 |

**单选和多选的 Esc。** 普通页面沿用 Base UI 默认行为。输入框有焦点且列表已完全收起时，Esc 会清空已选值。在 DSH 的 `Drawer` 和包了 `PortalContainerProvider` 的 `Modal` 里，列表展开时 Esc 先收列表，列表已收起时 Esc 交给外壳关闭，保留选择。正在组字时，Esc 留给输入法。调用方的 `onKeyDown` 先执行，可通过 `preventBaseUIHandler()` 接管按键。多选标签的方向键和删除键见上表。[Base UI 多选示例](https://base-ui.com/react/components/combobox#multiple-select)

### 抽屉

```tsx
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'

<Drawer open={open} onClose={close} title="更多筛选" closeLabel="关闭" footer={<Button variant="primary" onClick={apply}>应用</Button>}>
  {/* 表单 */}
</Drawer>
```

壳是 DSH 的 `Modal`：遮罩、按 Esc 关闭、焦点留在里面、关掉以后焦点回到打开它的按钮，都是 DSH 的行为。正文已经包好了 `PortalContainerProvider`。缺省从右边出来、宽 420px（`side`、`width` 可改）。打开以后焦点先落在关闭按钮上；要换成正文里的某个控件，给它加 `data-modal-autofocus` 属性（DSH 的约定）。

### 数据表格

```tsx
import { DataTable, type DataTableColumn, type DataTableSort } from '@jx/ui-kit'

const columns: DataTableColumn<Equipment>[] = [
  { id: 'code', title: '设备编号', value: row => row.code, sortable: true, width: 120 },
  { id: 'status', title: '状态', render: row => <Tag tone="success">{row.status}</Tag> },
  { id: 'hours', title: '累计运行（小时）', value: row => row.hours, sortable: true, align: 'end' },
]

<DataTable
  label="设备台账"
  columns={columns}
  rows={rows}
  getRowId={row => row.id}
  labels={{
    loading: '正在加载…',
    empty: '没有符合条件的设备',
    selectAll: '全选',
    selectRow: index => `选择第 ${index + 1} 行`,
    sortBy: (title, next) => `按${title}排序`,
  }}
  loading={loading}
  sort={sort}
  onSortChange={setSort}
  selectable
  selectedIds={selectedIds}
  onSelectionChange={setSelectedIds}
  footer={<span>共 {rows.length} 台</span>}
/>
```

要点：

- **给什么行显示什么行。** 排序是受控的：用户点表头，组件只通知 `onSortChange`，由调用方决定重新取数（服务端排序）还是在本地排（`sortRows` 是现成的本地排序函数）。分页、筛选同理，组件不管。
- **文字全部由调用方给**（`labels`）。组件不碰 DSH 的语言服务，也不碰 Qian 的，所以两边都能用。
- **加载中有两种样子**：没有行时显示加载状态；已有行时保留旧行并置灰，避免表格闪一下变空。
- 表头的排序按钮带 `aria-sort`；全选框有「部分选中」这一态。

完整的属性说明在 `src/data-table/types.ts` 的注释里。实际用法见 `plugins/enterprise-workbench/src/client/WorkbenchPage.tsx`。

### 和 Qian 原件的差别

原件是 Qian 仓库里的 `packages/qian/data/src/components/data-table.tsx`（`@cavailab/qian-data`）。

| | Qian 原件 | 这里 |
|---|---|---|
| 行为从哪来 | TanStack Table 的七个功能模块 | 自己写的排序与选择逻辑（`sort.ts`，94 行） |
| 控件 | Qian 的 `Button`、`Checkbox`、`Select`、`Pagination`、`Popover` 等 12 个 | DSH 的图标和 `StateDot`；全选框是原生 `input` |
| 样式 | Tailwind 类名 | CSS Modules 加 `--dsw-*` 变量（167 行） |
| React | 19 | 18（DSH 给插件共享的是 18.3.1） |
| 文字 | `PlatformI18n` | 调用方传 `labels` |
| 有的功能 | 排序、行选择、分页、列筛选、列固定、列宽拖动、显示列开关、工具行、出错重试 | 排序、行选择、加载中、空状态、页脚 |

没迁的功能（分页、列筛选、列固定、列宽、显示列、工具行、出错重试、从右到左排版）不是做不了，是现在只做了最小版本。要哪个补哪个。

## 放进 DSH 弹窗的两条规矩

DSH 的弹窗打开时在整个页面上听按键：Esc 没被别人处理掉，就关最上面那层；焦点跑到弹窗外面（菜单除外），就把 Tab 拦下来，把焦点拉回弹窗。本包的弹层缺省挂在页面最外层，会撞上这条。在 DSH 里实测，照下面两条做就不冲突：

1. **弹层落在弹窗里面。** 在 DSH 的 `Modal` 的正文外面包一层 `PortalContainerProvider`。它在弹窗里放一个不占位置的容器，里面的下拉、选择器、日期面板都挂进这个容器，DSH 就把它们当成弹窗的一部分：下拉里按 Tab，下拉关闭、焦点到下一个字段；日期面板打开时焦点在日期格上，按 Tab 面板关闭、焦点到下一个字段，按 Shift+Tab 回到翻月的按钮；按 Esc 只关弹层，再按一次才关弹窗；弹层也不会被弹窗的卡片裁掉。不包的话，在下拉里按 Tab，焦点被拉到弹窗的关闭按钮上，下拉还开着。本包的 `Drawer` 已经包好了。容器还接住一种情况：弹层收起有约 150 毫秒的动画，很快地连按 Tab 时焦点会落进正在收起的弹层（日期面板里有按钮），弹层一卸载焦点就掉到 body、再被 DSH 拉回弹窗开头；容器把这种焦点接着交给它后面的元素（一般是页脚的按钮），Shift+Tab 时交给前面的。

   ```tsx
   <Modal open={open} onClose={close} title="导出" closeLabel="关闭">
     <PortalContainerProvider>
       {/* 用到下拉、选择器、日期的表单 */}
     </PortalContainerProvider>
   </Modal>
   ```

2. **壳用 DSH 的。** 对话框用 DSH 的 `Modal`，抽屉用本包的 `Drawer`（也是 DSH 的 `Modal` 改的）。shadcn 的对话框、抽屉、侧边面板、确认框不进这个包：第三方的对话框和 DSH 的菜单互不认识，在里面打开 DSH 的菜单，方向键不动，按 Esc 菜单和对话框一起关。

层级：弹层是 1100，和 DSH 的浮层菜单同一层；DSH 的弹窗是 1000。两个数在 `LAYER` 里。

### 弹层展开时的 `aria-hidden-focus`

在浅色 DSH 网页宿主中，用 axe-core 4.14.1 检查展开的弹层、同一行的车间、类别、上次保养和「更多筛选」。类别每次放一种带搜索的选择器。下表按 axe 标出的 DOM 节点计数，同一行放进 DSH 的 `Modal` 后再测一次。

| 展开的控件 | 页面 | Modal | 标出的元素 | 从弹层按 Tab 后的焦点 |
|---|---|---|---|---|
| 带搜索的单选 | 4 处违规 | 4 处待人工复核 | 车间、上次保养、「更多筛选」三个按钮，以及单选展开按钮的外层 | 从输入框到自身的展开按钮 |
| 带搜索的多选 | 3 处违规 | 3 处待人工复核 | 车间、上次保养、「更多筛选」 | 从输入框到上次保养 |
| 下拉选择（`Select`） | 4 处待人工复核 | 4 处待人工复核 | 弹层内外各 2 个用于引导焦点的 `span` | 从车间选项到类别输入框 |
| 日期选择（`DatePicker`） | 6 处待人工复核 | 6 处待人工复核 | 同样的 4 个焦点守卫，另有 2 个未标内外位置的守卫 | 从日期格到「更多筛选」 |

Base UI 1.9.0 的 `ComboboxPopup` 在输入框位于弹层外时以模态方式管理焦点（`focusManagerModal = !inputInsidePopup || modal`）。它把外部控件或其祖先标为 `aria-hidden="true"`，同时允许键盘焦点离开输入框。页面上，这些可聚焦控件因此命中 `aria-hidden-focus`（serious）。DSH 的 Modal 打开时，axe 把同一组节点列为待人工复核。

八种情况下按 Tab 都会收起弹层。单选和多选收起后，邻近控件的隐藏标记随即撤销；下拉选择和日期选择的邻近控件始终没有被标为 `aria-hidden`，收起时焦点守卫从 DOM 移除。组件库沿用上游的焦点管理，以保留上述键盘顺序。实际读屏朗读尚未核对。

扫描时应把同一行或同一表单的相邻控件包括在内，列表收起和展开时各扫一遍。展开时弹层外的按钮会被标为读屏隐藏，收起时才能检查到按钮自身的名字。

## 加一个组件怎么做

1. **先看 DSH 有没有。** `@deepseek-ai/dsh-client-ui-primitives` 里有的（按钮、输入框、复选框、开关、标签、提示、菜单、弹窗、轻提示、分段切换、图标等），直接用 DSH 的，不进这个包。
2. **生成。** 在 `packages/ui-kit` 里：

   ```bash
   pnpm run ui:add <组件名…>
   ```

   它用固定版本的 shadcn 命令行（4.23.0），按 `components.json` 把组件写进 `src/ui/`，要联网读 shadcn 的组件清单。已有的文件不覆盖，要覆盖加 `--overwrite`。命令行想装的依赖不会真装（它装的时候不带版本，会把已有的依赖顶成 `^` 范围），只打印出来：哪些已经有，哪些缺了、生成的代码有没有用到。缺的按精确版本补：`pnpm add -E <名字>@<版本>`，挑发布两周以上的版本。
3. **适配。** `ui:add` 生成完自动跑一遍 `tools/adapt-generated.mjs`；单独跑是 `pnpm run ui:adapt [文件…]`，不给文件就过一遍整个 `src/ui/`，跑几遍结果都一样。它做机械的部分：去掉 `"use client"`；路径别名换成相对路径；层级换成 1100；圆角变量换成 DSH 的；补上漏掉的前缀；`*.Portal` 接上落脚容器；在 React 18 上收不到 ref 的组件改成 `forwardRef`（靠类型检查器判断，不用点名）；引入样式入口。改不了的打印出来、退出码 1，留给人改。
4. **手调到和 DSH 的控件一致。** 照下面「写组件的规矩」第 3、4 条。输入框一类的外框用 `lib/field.ts` 的 `fieldFrame`、`fieldPadding`、`fieldFocus`、`fieldPlaceholder`，弹层的卡片和选项用 `popupCard`、`popupItem`；尺寸、圆角、字号对照 DSH 的同类控件。在文件开头写一段注释：哪些是生成的，手调了什么。
5. **导出。** `src/index.ts` 里只导出给插件用的部分。生成时一起带进来的按钮、输入框这类，DSH 已经有，只给内部用。
6. **许可。** 新引进的、会打进插件包的依赖，补进 `NOTICE.md`。
7. **检查。** `pnpm run typecheck && pnpm run test`。
8. **在真的 DSH 里看一遍。** 放进一个插件（比如 `enterprise-workbench`），浅色、深色各看一次；放进 DSH 的弹窗和抽屉里按 Tab、Esc，结果要和上一节说的一样。

## 写组件的规矩

照 DSH 自己的组件和在 DSH 里实测的结果定的，生成的和手写的组件都照做：

1. **DSH 有的控件用 DSH 的**（`@deepseek-ai/dsh-client-ui-primitives`），这里只补它没有的，也不转手导出 DSH 的控件。
2. **样式。** 生成的组件用 Tailwind，类名都带 `jx:` 前缀，只用本包的样式入口，不另起一份 Tailwind 配置。手写的组件可以用 CSS Modules（`x.module.css`，类名在构建时加哈希，不会和 DSH 或别的插件撞）。全局样式（`x.global.css`）只在必须盖住别人的样式时用。
3. **颜色、圆角只用 DSH 的变量**，不写死色值。Tailwind 的语义色（`bg-primary`、`border-input`、`text-muted-foreground` 等）和圆角（`rounded-xs` 到 `rounded-xl`）在样式入口里都对到了 `--dsw-*`；对照表里没有的，直接写变量，如 `jx:bg-(--dsw-alias-bg-layer-1)`。这样深浅两种模式、品牌包换的主题色都自动跟着走。用哪个变量，照 DSH 同类组件的样式抄（DSH 源码里 `packages/client/ui-*/src/client/*.module.css`）；DSH 没有一份给第三方的变量清单。
4. **尺寸照 DSH 的同类控件。** 输入框一类和 DSH 的输入框一样：圆角 12px、0.5px 的边框、字号 14px、行高 22px，高度由上下 5px 的内边距加行高撑出来（100% 缩放下是 34px）。不写死高度，写死的在有的缩放比例下和 DSH 对不齐。小号圆角 8px、字号 13px。弹层的卡片圆角 16px、内边距 4px、用 DSH 的浮层阴影；选项最矮 34px、字号 13px。这些都在 `lib/field.ts` 里，直接用。
5. **正圆和胶囊形要 `corner-shape: round`。** DSH 的主题给所有元素设了超椭圆圆角，`border-radius: 50%` 的圆会被压成方圆角（实测）。样式入口里给 `jx:rounded-full` 统一加了；手写的 CSS 要自己写。
6. **只用 React 18 有的接口。** DSH 给插件共享的是 React 18.3.1，shadcn 生成的代码按 React 19 写（`ref` 当普通属性传）。把 props 交给 DOM 元素或别的收 ref 的组件时，要用 `forwardRef` 包起来、把 ref 交下去，不要从 props 里解构 `ref`。收不到 ref 时不报错，只是弹层找不到该对齐的元素。类型检查查不出来，`pnpm run test` 里有专门的检查。
7. **弹层要能落进 DSH 的弹窗**：`*.Portal` 的 `container` 用 `usePortalContainer()` 取，层级 1100。适配脚本会做；手写的弹层自己照做。
8. **文字不写死在组件里**，由调用方传进来。

## 样式入口

`src/styles/jx.tailwind.css` 和 shadcn 的标准写法相比改了这几处，都在 DSH 里实测过：

- **类名带 `jx:` 前缀**（`jx:flex`、`jx:hover:bg-accent`），只作用于自己的元素。
- **不引 Tailwind 的全局重置**：它重置整个页面，DSH 的界面也在这个页面里。换成一个小重置，只作用于带 `jx:` 类名的元素：盒模型、边框、内外边距，表单元素的字体和底色。
- **工具类不放进层**（`@layer`）。DSH 的样式都不分层，分层的规则遇上不分层的一定输，组件的圆角形状、焦点色会被 DSH 的全局规则盖掉。
- **深色跟着 DSH**：DSH 切到深色时 `body` 上有 `data-ds-dark-theme`，`jx:dark:` 认的是它。
- **语义色和圆角全部指到 DSH 的 `--dsw-*` 变量**，直接写在 `@theme inline` 里，不在页面上另挂 `--primary` 这类通用的变量名，免得和别的插件撞。
- **`jx:rounded-full` 带上 `corner-shape: round`**。

另外从 shadcn 抄了九条认 Base UI 状态属性的变体（`data-open:`、`data-checked:` 等），动画用 `tw-animate-css`。

## 迁组件时的难点

从 Qian 迁数据表格时碰到的，迁别的组件也会碰到：

1. **焦点管理、键盘操作、弹层定位这些行为**，Qian 的组件靠 Base UI 提供，DSH 没有 Base UI。现在本包也用 Base UI（随 shadcn 生成的组件带进来），带搜索的选择器、日期这类组件不用自己写这些行为，代价是 Base UI 打进了用它的插件包（体积见「还没做的」）。数据表格是手写的，用不到这些。
2. **TanStack Table 去掉了**，排序和选择自己写。分页、列筛选、列固定、列宽、显示列开关都要另外补。
3. **DSH 的 `Checkbox` 总是带文字标签，也没有「部分选中」**，全选框改用原生 `input`，配色照它的写法。
4. **DSH 没有给第三方的变量清单**，表格的边框、悬停、选中色是照 DSH 同类组件的样式抄的。
5. **React 19 → 18**（DSH 共享给插件的是 18.3.1）。
6. **文字**：Qian 用 `PlatformI18n`，这里改成调用方传 `labels`。
7. 显示上的小问题：表头有全角括号时排序按钮差 1.5px（改成 `vertical-align: middle`）；正圆要加 `corner-shape: round`（见上面「写组件的规矩」第 5 条）。

DSH 的基础组件（`@deepseek-ai/dsh-client-ui-primitives`）能直接用的有按钮、输入框、开关、复选框、菜单、弹窗、提示、气泡、标签、分段切换、图片预览，大约覆盖 Qian 基础组件的一半。DSH 没有的：带搜索的选择器、日期与时间选择、树与树选择、侧滑抽屉（有 `Modal`）；其中带搜索的选择器、日期选择、抽屉本包现在有了。按 JSON Schema 生成表单（Qian 的 SchemaForm）依赖 react-hook-form 和 ajv，可以作为私有副本打进插件包（DSH 允许），要看体积；DSH 自己的 `SettingsForm` 能不能脱离设置页用，没试过。

## 检查

在仓库根目录运行：

```bash
pnpm --filter @jx/ui-kit typecheck
pnpm --filter @jx/ui-kit test
```

`pnpm run test` 包含两组检查：

- Node 单测（`node --test "tests/*.test.ts"`）：数据表格排序与选择逻辑，以及 `src/` 下全部组件在 React 18 上都能收到 `ref`（`tools/react18-refs.mjs`）。这一条类型检查替代不了：按 React 19 写的组件在 React 18 的类型下 0 个错误。
- Vitest 渲染测试（`tests/components.test.tsx`）：覆盖 `Field` 一组、`PasswordInput`（显示密码切换与大写锁定提示）、`Notice`、`Spinner` 与 `DataTable`（受控分页与按行禁用勾选）。`tests/combobox-multi.test.tsx` 还验证多选的数组回调、按名移除指定标签、禁用态，以及有选中项时在弹窗中分两次按 Esc。`tests/combobox-dialog-esc.test.tsx` 验证单选在弹窗和普通页面里的 Esc、组字期间的按键，以及调用方接管按键。

DSH 插件构建脚本与 Tailwind 样式编译测试已独立迁至 [`packages/plugin-build`](../plugin-build/README.md)；品牌对比度检查在 [`plugins/brand-theme`](../../plugins/brand-theme/README.md)。

## 还没做的

- **每个插件各打一份组件库。** 样板插件用了这几个组件，浏览器一半从 24 KB 涨到 769 KB（gzip 后从 7 KB 到 174 KB），其中 Base UI 约占六成，日期一组（react-day-picker、date-fns）近两成。组件库做成一个插件、各插件共用一份，在 DSH 里试过，可行：提供方 366 KB，两个使用方各 6.5 KB，模块在页面里只执行一次。还没做。设备台账样板的 `lib/client.js` 启用多选前为 789,024 字节，启用后为 792,262 字节。以 `gzip -n -c` 压缩，分别为 178,684 和 179,657 字节。
- 每个用组件的插件注入自己的一份 Tailwind 样式，规则相同，重复但不冲突。编出来的样式包含本包所有组件的类名，和插件用了几个组件无关。
- 弹层的卡片用不透明的底色。DSH 自己的菜单是半透明加模糊，DSH 在 macOS 的桌面上还要多垫一层，没有照搬。
- 本包只在网页端核对过，其中多选已用浏览器模拟中文组字并提交「数控」，验证了搜索结果和键盘选择。桌面壳、系统中文输入法候选窗和读屏软件的实际朗读尚未核对。
- 时间选择、日期范围、树与树选择还没有。
