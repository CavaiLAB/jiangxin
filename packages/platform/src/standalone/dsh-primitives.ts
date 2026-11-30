/**
 * 独立宿主使用的 DSH 基础控件轻量出口。
 *
 * 直接从 @deepseek-ai/dsh-client-ui-primitives/src/* 导出界面原语与图标，避开主入口 lib/index.js
 * 里供对话/代码视图使用的 shiki、katex、markdown 等重型依赖，使管理端和认证页只打进实际用到的控件。
 *
 * 业务插件代码照常写 `import { Button, Modal, ... } from '@deepseek-ai/dsh-client-ui-primitives'`：
 *   - 构建为 DSH 插件时，jx-dsh-plugin-build 将它外置到 DSH 共享模块表；
 *   - 构建为独立应用（/admin/、/login/）时，Vite alias 将它指到本文件。
 */
export { Button, type ButtonVariant } from '@deepseek-ai/dsh-client-ui-primitives/src/Button.tsx'
export { Checkbox } from '@deepseek-ai/dsh-client-ui-primitives/src/Checkbox.tsx'
export { Input } from '@deepseek-ai/dsh-client-ui-primitives/src/Input.tsx'
export {
  Menu,
  MenuItemButton,
  type MenuEntry,
  type MenuItem,
  type MenuItemButtonProps,
  type MenuLabel,
  type MenuSeparator,
} from '@deepseek-ai/dsh-client-ui-primitives/src/Menu.tsx'
export { MenuGroup } from '@deepseek-ai/dsh-client-ui-primitives/src/MenuGroup.tsx'
export { Modal } from '@deepseek-ai/dsh-client-ui-primitives/src/Modal.tsx'
export { Pill } from '@deepseek-ai/dsh-client-ui-primitives/src/Pill.tsx'
export {
  SegmentedControl,
  type SegmentedControlOption,
} from '@deepseek-ai/dsh-client-ui-primitives/src/SegmentedControl.tsx'
export { SegmentedTabs, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives/src/SegmentedTabs.tsx'
export { StateDot, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives/src/StateDot.tsx'
export { Switch } from '@deepseek-ai/dsh-client-ui-primitives/src/Switch.tsx'
export { Tag, type TagTone } from '@deepseek-ai/dsh-client-ui-primitives/src/Tag.tsx'
export { Toast } from '@deepseek-ai/dsh-client-ui-primitives/src/Toast.tsx'
export { Tooltip, TooltipSuppression, type TooltipSide } from '@deepseek-ai/dsh-client-ui-primitives/src/Tooltip.tsx'
export * from '@deepseek-ai/dsh-client-ui-primitives/src/icons/index.tsx'
