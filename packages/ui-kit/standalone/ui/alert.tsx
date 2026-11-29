import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/*
 * 提示条。shadcn 4.23.0（base-nova）生成，按设计规范第一版手调：
 *   - 语义色成组用：底色、边框、文字一起换，另有图标，不只靠颜色区分（WCAG 1.4.1）；
 *   - 去掉 shadcn 的 destructive 只换文字色的写法，改成 danger、warning 两种，加 neutral；
 *   - role 由调用方决定：缺省 "alert"（出错时马上念出来）；静态的说明传 role="status" 或 role={undefined}；
 *   - 去掉右上角的操作位（AlertAction），现在用不到；React 18：forwardRef。
 */

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-md border px-3 py-2.5 text-left text-sm has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:mt-[3px] *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        neutral: "border-border bg-muted text-foreground",
        danger: "border-danger-border bg-danger-surface text-danger",
        warning: "border-warning-border bg-warning-surface text-warning",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
)

const Alert = React.forwardRef(function Alert(
  { className, variant, role = "alert", ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return <div ref={ref} data-slot="alert" role={role} className={cn(alertVariants({ variant }), className)} {...props} />
})

const AlertTitle = React.forwardRef(function AlertTitle(
  { className, ...props }: React.ComponentProps<"div">,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return <div ref={ref} data-slot="alert-title" className={cn("font-medium group-has-[>svg]/alert:col-start-2", className)} {...props} />
})

const AlertDescription = React.forwardRef(function AlertDescription(
  { className, ...props }: React.ComponentProps<"div">,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  return (
    <div
      ref={ref}
      data-slot="alert-description"
      className={cn("text-sm group-has-[>svg]/alert:col-start-2 [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-3 [&_p:not(:last-child)]:mb-2", className)}
      {...props}
    />
  )
})

export { Alert, AlertTitle, AlertDescription, alertVariants }
