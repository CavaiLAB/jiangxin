/**
 * @jx/ui-kit/standalone：给不在 DSH 里跑、自己占着整个页面的应用用的基础组件（认证页，以后的管理端独立页面）。
 *
 * 和主入口 @jx/ui-kit 的分工：主入口给 DSH 插件用，类名带 jx: 前缀、颜色取 DSH 的 --dsw-* 变量、DSH 有的控件
 * 直接用 DSH 的；这里不依赖 DSH，颜色、字号、圆角取匠心设计规范的样式变量（tokens.css），类名不带前缀。
 *
 * 样式不在这里引：应用在自己的样式入口里引 Tailwind 和 @jx/ui-kit/standalone/theme.css（见 theme.css 开头）。
 * 组件按 shadcn 4.23.0（base-nova）生成后手调，写法和 React 18 的要求同主入口，见 README「不在 DSH 里跑的页面」。
 */
export { Alert, AlertDescription, AlertTitle, alertVariants } from './ui/alert.tsx'
export { Button, buttonVariants } from './ui/button.tsx'
export { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldSeparator } from './ui/field.tsx'
export { Input } from './ui/input.tsx'
export { Label } from './ui/label.tsx'
export { PasswordInput, type PasswordInputProps } from './ui/password-input.tsx'
export { Separator } from './ui/separator.tsx'
export { Spinner, type SpinnerProps } from './ui/spinner.tsx'
export { cn } from 'cn'
export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog.tsx'
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select.tsx'
export { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs.tsx'
export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table.tsx'
export { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu.tsx'
export { ComboboxInput } from './ui/combobox.tsx'
export { Textarea } from './ui/textarea.tsx'
export { Badge } from './ui/badge.tsx'
