import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/*
 * 按钮。shadcn 4.23.0（base-nova）生成，按设计规范第一版手调：
 *   - 高度三级 32 / 40 / 44px（sm / default / lg），圆角 md（6px），字重 500；
 *   - 焦点用全局的 2px 实线外框，去掉半透明光晕和按下时下沉一像素；
 *   - 禁用 0.5 不透明度；忙的时候传 disabled 加 focusableWhenDisabled，焦点不丢；
 *   - React 18：forwardRef。
 */

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent font-medium whitespace-nowrap transition-colors duration-150 ease-standard select-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:not-disabled:not-aria-disabled:bg-primary-hover",
        outline: "border-input bg-surface text-foreground hover:not-disabled:not-aria-disabled:bg-accent aria-expanded:bg-accent",
        secondary: "bg-muted text-foreground hover:not-disabled:not-aria-disabled:bg-accent",
        ghost: "text-foreground hover:not-disabled:not-aria-disabled:bg-accent aria-expanded:bg-accent",
        destructive: "border-danger-border bg-surface text-danger hover:not-disabled:not-aria-disabled:bg-danger-surface",
        link: "rounded-sm border-0 text-link underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-sm",
        default: "h-10 px-4 text-sm",
        lg: "h-11 px-5 text-base",
        icon: "size-10",
        "icon-sm": "size-8",
      },
    },
    // 链接样式不占按钮的高度和内边距：放在尺寸之后，覆盖掉尺寸给的高和左右内边距。
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef(function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>, ref: React.ForwardedRef<HTMLElement>) {
  return (
    <ButtonPrimitive
      ref={ref}
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
})

export { Button, buttonVariants }
