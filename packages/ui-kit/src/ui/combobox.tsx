import * as React from "react"
import { Combobox as ComboboxPrimitive } from "@base-ui/react"
import { cn } from "cn"

import { IconCloseOutlineRegular, Tag } from "@deepseek-ai/dsh-client-ui-primitives"
import { Button } from "./button.tsx"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "./input-group.tsx"
import { ChevronDownIcon, XIcon, CheckIcon } from "lucide-react"
import { usePortalContainer } from "../lib/portal-container.tsx"
import { fieldFrame, fieldPadding, fieldPlaceholder, popupCard, popupItem } from "../lib/field.ts"
import "../styles/jx.tailwind.css"

/*
 * 带搜索的选择器。shadcn 4.23.0（base-nova）生成，适配脚本处理过（forwardRef、弹层层级 1100、弹层落在 DSH 弹窗里）。
 * 手调：输入框的外框照 DSH 的输入框（lib/field.ts），打开时边框也换色；弹层和行照 DSH 的菜单卡片，离输入框 4px；
 * 列表露出滚动条（shadcn 用 no-scrollbar 藏起来，DSH 的列表都露着，样式归 DSH 的主题管）。
 * 多选也用这个外框，按行换行。Chip 的键盘操作和 ref 由 Base UI 接收，里面直接用 DSH 的中性 Tag：
 * 100% 缩放下高 19px、字号 11px、行高 17px、圆角 999px，底色 --dsw-alias-bg-module-platform。
 * 删除按钮覆盖标签末端，24×24px 的命中区域不参与行高计算。
 */

const SingleInputFrameContext = React.createContext<{
  frame: HTMLDivElement | null
  setFrame: React.RefCallback<HTMLDivElement>
} | null>(null)

function Combobox<Value, Multiple extends boolean | undefined = false, Item = Value>(
  props: ComboboxPrimitive.Root.Props<Value, Multiple, Item>
) {
  const [frame, setFrame] = React.useState<HTMLDivElement | null>(null)
  const singleInput = React.useMemo(() => ({ frame, setFrame }), [frame])
  return (
    <SingleInputFrameContext.Provider value={props.multiple ? null : singleInput}>
      <ComboboxPrimitive.Root<Value, Multiple, Item> {...props} />
    </SingleInputFrameContext.Provider>
  )
}

function ComboboxValue({ ...props }: ComboboxPrimitive.Value.Props) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />
}

const ComboboxTrigger = React.forwardRef(function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props, ref: React.ForwardedRef<HTMLButtonElement>) {
  return (
    <ComboboxPrimitive.Trigger ref={ref}
      data-slot="combobox-trigger"
      className={cn("jx:[&_svg:not([class*=size-])]:size-4", className)}
      {...props}
    >
      {children}
      <ChevronDownIcon className="jx:pointer-events-none jx:size-4 jx:text-muted-foreground" />
    </ComboboxPrimitive.Trigger>
  )
})

const ComboboxClear = React.forwardRef(function ComboboxClear({ className, ...props }: ComboboxPrimitive.Clear.Props, ref: React.ForwardedRef<HTMLButtonElement>) {
  return (
    <ComboboxPrimitive.Clear ref={ref}
      data-slot="combobox-clear"
      render={<InputGroupButton variant="ghost" size="icon-xs" />}
      className={cn(className)}
      {...props}
    >
      <XIcon className="jx:pointer-events-none" />
    </ComboboxPrimitive.Clear>
  )
})

type InputKeyDown = NonNullable<ComboboxPrimitive.Input.Props["onKeyDown"]>

function useComboboxDialogKeyDown(onKeyDown?: InputKeyDown): InputKeyDown {
  const portalContainer = usePortalContainer()
  return event => {
    onKeyDown?.(event)
    if (event.key !== "Escape" || event.baseUIHandlerPrevented || !portalContainer?.closest('[role="dialog"]')) return

    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      // 让输入法取消组字，选择器和弹窗都不处理这次 Esc。
      event.preventBaseUIHandler()
      event.stopPropagation()
    } else if (event.currentTarget.getAttribute("aria-expanded") === "false") {
      // 列表已收起，保留当前选择，让 Esc 冒泡给 DSH 关闭外壳。
      event.preventBaseUIHandler()
    }
  }
}

type ComboboxInputProps = ComboboxPrimitive.Input.Props & (
  | { showTrigger?: boolean; triggerLabel: string }
  | { showTrigger: false; triggerLabel?: never }
) & (
  | { showClear?: boolean; clearLabel: string }
  | { showClear?: false; clearLabel?: never }
)

const ComboboxInput = React.forwardRef(function ComboboxInput({
  className,
  children,
  disabled = false,
  showTrigger = true,
  triggerLabel,
  showClear = false,
  clearLabel,
  onKeyDown,
  ...props
}: ComboboxInputProps, ref: React.ForwardedRef<HTMLInputElement>) {
  const handleKeyDown = useComboboxDialogKeyDown(onKeyDown)
  const singleInput = React.useContext(SingleInputFrameContext)
  return (
    <InputGroup ref={singleInput?.setFrame} className={cn("jx:w-auto jx:has-data-popup-open:border-ring", className)}>
      <ComboboxPrimitive.Input ref={ref}
        onKeyDown={handleKeyDown}
        render={<InputGroupInput disabled={disabled} />}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          <InputGroupButton
            size="icon-xs"
            variant="ghost"
            render={<ComboboxTrigger />}
            aria-label={triggerLabel}
            data-slot="input-group-button"
            className="jx:group-has-data-[slot=combobox-clear]/input-group:hidden jx:data-pressed:bg-transparent"
            disabled={disabled}
          />
        )}
        {showClear && <ComboboxClear aria-label={clearLabel} disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  )
})

const ComboboxContent = React.forwardRef(function ComboboxContent({
  className,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: ComboboxPrimitive.Popup.Props &
  Pick<
    ComboboxPrimitive.Positioner.Props,
    "side" | "align" | "sideOffset" | "alignOffset" | "anchor"
  >, ref: React.ForwardedRef<HTMLDivElement>) {
  const portalContainer = usePortalContainer()
  const singleInput = React.useContext(SingleInputFrameContext)
  return (
    <ComboboxPrimitive.Portal container={portalContainer}>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        anchor={anchor ?? singleInput?.frame ?? undefined}
        className="jx:isolate jx:z-[1100]"
      >
        <ComboboxPrimitive.Popup ref={ref}
          data-slot="combobox-content"
          data-chips={!singleInput && !!anchor}
          className={cn(
            popupCard,
            "jx:group/combobox-content jx:relative jx:max-h-(--available-height) jx:w-(--anchor-width) jx:max-w-(--available-width) jx:origin-(--transform-origin) jx:overflow-hidden jx:duration-100 jx:data-[chips=true]:min-w-(--anchor-width) jx:data-[chips=true]:motion-reduce:animate-none jx:data-[side=bottom]:slide-in-from-top-2 jx:data-[side=inline-end]:slide-in-from-left-2 jx:data-[side=inline-start]:slide-in-from-right-2 jx:data-[side=left]:slide-in-from-right-2 jx:data-[side=right]:slide-in-from-left-2 jx:data-[side=top]:slide-in-from-bottom-2 jx:*:data-[slot=input-group]:m-1 jx:*:data-[slot=input-group]:mb-0 jx:*:data-[slot=input-group]:h-8 jx:*:data-[slot=input-group]:border-input/30 jx:*:data-[slot=input-group]:bg-input/30 jx:*:data-[slot=input-group]:shadow-none jx:data-open:animate-in jx:data-open:fade-in-0 jx:data-open:zoom-in-95 jx:data-closed:animate-out jx:data-closed:fade-out-0 jx:data-closed:zoom-out-95",
            !singleInput?.frame && "jx:min-w-[calc(var(--anchor-width)+--spacing(7))]",
            className
          )}
          {...props}
        />
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
})

const ComboboxList = React.forwardRef(function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.List ref={ref}
      data-slot="combobox-list"
      className={cn(
        "jx:max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] jx:scroll-py-1 jx:overflow-y-auto jx:overscroll-contain jx:p-1 jx:data-empty:p-0",
        className
      )}
      {...props}
    />
  )
})

const ComboboxItem = React.forwardRef(function ComboboxItem({
  className,
  children,
  ...props
}: ComboboxPrimitive.Item.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.Item ref={ref}
      data-slot="combobox-item"
      className={cn(
        popupItem,
        "jx:data-highlighted:bg-accent jx:data-highlighted:text-accent-foreground jx:not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground jx:data-disabled:pointer-events-none jx:data-disabled:opacity-40 jx:[&_svg]:pointer-events-none jx:[&_svg]:shrink-0 jx:[&_svg:not([class*=size-])]:size-3.5",
        className
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        render={
          <span className="jx:pointer-events-none jx:absolute jx:right-2 jx:flex jx:size-4 jx:items-center jx:justify-center" />
        }
      >
        <CheckIcon aria-hidden="true" className="jx:pointer-events-none" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  )
})

const ComboboxGroup = React.forwardRef(function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.Group ref={ref}
      data-slot="combobox-group"
      className={cn(className)}
      {...props}
    />
  )
})

const ComboboxLabel = React.forwardRef(function ComboboxLabel({
  className,
  ...props
}: ComboboxPrimitive.GroupLabel.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.GroupLabel ref={ref}
      data-slot="combobox-label"
      className={cn("jx:px-2 jx:py-1 jx:text-xs jx:text-muted-foreground", className)}
      {...props}
    />
  )
})

function ComboboxCollection({ ...props }: ComboboxPrimitive.Collection.Props) {
  return (
    <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />
  )
}

const ComboboxEmpty = React.forwardRef(function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.Empty ref={ref}
      data-slot="combobox-empty"
      className={cn(
        "jx:hidden jx:w-full jx:justify-center jx:py-2 jx:text-center jx:text-[13px] jx:leading-5 jx:text-muted-foreground jx:group-data-empty/combobox-content:flex",
        "jx:group-data-[chips=true]/combobox-content:flex jx:group-data-[chips=true]/combobox-content:empty:py-0",
        className
      )}
      {...props}
    />
  )
})

const ComboboxSeparator = React.forwardRef(function ComboboxSeparator({
  className,
  ...props
}: ComboboxPrimitive.Separator.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.Separator ref={ref}
      data-slot="combobox-separator"
      className={cn("jx:mx-2 jx:my-[3px] jx:h-[0.5px] jx:bg-border", className)}
      {...props}
    />
  )
})

const ComboboxChips = React.forwardRef(function ComboboxChips({
  className,
  ...props
}: ComboboxPrimitive.Chips.Props, ref: React.ForwardedRef<HTMLDivElement>) {
  return (
    <ComboboxPrimitive.Chips ref={ref}
      data-slot="combobox-chips"
      className={cn(
        fieldFrame,
        fieldPadding,
        "jx:flex jx:min-w-0 jx:cursor-text jx:flex-wrap jx:items-center jx:gap-x-1 jx:gap-y-1.5",
        "jx:has-[[data-slot=combobox-chip-input]:focus-visible]:border-ring jx:has-data-popup-open:border-ring jx:has-[[data-slot][aria-invalid=true]]:border-destructive",
        "jx:has-[input:disabled]:cursor-not-allowed jx:has-[input:disabled]:opacity-50 jx:motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  )
})

type ComboboxChipProps = ComboboxPrimitive.Chip.Props & (
  | { showRemove?: boolean; removeLabel: string }
  | { showRemove: false; removeLabel?: never }
)

const ComboboxChip = React.forwardRef(function ComboboxChip({
  className,
  children,
  showRemove = true,
  removeLabel,
  ...props
}: ComboboxChipProps, ref: React.ForwardedRef<HTMLDivElement>) {
  const labelId = React.useId()
  return (
    <ComboboxPrimitive.Chip ref={ref}
      role="group"
      data-slot="combobox-chip"
      className={cn(
        "jx:relative jx:inline-flex jx:max-w-full jx:items-center jx:rounded-full jx:focus-visible:outline-2 jx:focus-visible:outline-ring",
        className
      )}
      {...props}
      aria-labelledby={props["aria-labelledby"] ?? (props["aria-label"] ? undefined : labelId)}
    >
      <Tag tone="neutral" className="jx:min-w-0">
        <span id={labelId} className={cn("jx:truncate", showRemove && "jx:pe-4")}>{children}</span>
      </Tag>
      {showRemove && (
        <ComboboxPrimitive.ChipRemove
          render={<Button variant="ghost" size="icon-xs" />}
          aria-label={removeLabel}
          data-slot="combobox-chip-remove"
          className="jx:absolute jx:end-0 jx:top-1/2 jx:-translate-y-1/2 jx:rounded-full jx:aria-disabled:pointer-events-none"
        >
          <IconCloseOutlineRegular size={12} className="jx:size-3" />
        </ComboboxPrimitive.ChipRemove>
      )}
    </ComboboxPrimitive.Chip>
  )
})

const ComboboxChipsInput = React.forwardRef(function ComboboxChipsInput({
  className,
  onKeyDown,
  ...props
}: ComboboxPrimitive.Input.Props, ref: React.ForwardedRef<HTMLInputElement>) {
  const handleKeyDown = useComboboxDialogKeyDown(onKeyDown)
  return (
    <ComboboxPrimitive.Input ref={ref}
      data-slot="combobox-chip-input"
      onKeyDown={handleKeyDown}
      className={cn(fieldPlaceholder, "jx:min-w-[min(4rem,100%)] jx:flex-1 jx:text-sm jx:leading-[22px] jx:outline-none jx:disabled:cursor-not-allowed", className)}
      {...props}
    />
  )
})

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null)
}

export {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
}
